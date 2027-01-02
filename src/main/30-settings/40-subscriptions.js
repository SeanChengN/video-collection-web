// Keep image traffic below the worker's request-thread limit.
const FeedPictures = (() => {
    const queue = [];
    let active = 0;
    function pump() {
        while (active < 2 && queue.length) {
            const job = queue.shift();
            if (!job.current()) { job.done(false); continue; }
            active++;
            load(job).then(job.done).finally(() => { active--; pump(); });
        }
    }
    async function directImage(response, signal) {
        const {direct} = await response.json();
        const target = new URL(direct);
        if (target.protocol !== 'https:' || target.port || target.username || target.password ||
            target.origin === location.origin) return null;
        const result = await fetch(target, {
            mode:'cors', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal
        });
        const type = result.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
        const limit = 8 * 1024 * 1024;
        if (!result.ok || !['image/jpeg','image/png','image/webp','image/gif'].includes(type) ||
            Number(result.headers.get('Content-Length')) > limit) {
            await result.body?.cancel();
            return null;
        }
        const reader = result.body.getReader();
        const chunks = [];
        let size = 0;
        for (;;) {
            const {done,value} = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > limit) {
                await reader.cancel();
                return null;
            }
            chunks.push(value);
        }
        return new Blob(chunks,{type});
    }
    async function load({image, url, current, cancel}) {
        try {
            for (let attempt = 0; attempt < 4 && current(); attempt++) {
                const timeout = AbortSignal.timeout(15000);
                const signal = cancel ? AbortSignal.any([cancel,timeout]) : timeout;
                const response = await fetch(url, {signal,redirect:'error'});
                if (response.status === 503) {
                    if (attempt === 3) return '繁忙';
                    await new Promise(resolve => setTimeout(resolve, 1000));
                    continue;
                }
                if (!current()) break;
                let blob;
                if (response.status === 502 && response.headers.get('Content-Type')?.startsWith('application/json')) {
                    blob = await directImage(response,signal);
                } else if (response.ok && response.headers.get('Content-Type')?.startsWith('image/')) {
                    blob = await response.blob();
                }
                if (!blob || !current()) break;
                const source = URL.createObjectURL(blob);
                try {
                    image.src = source;
                    await image.decode();
                    return current();
                } finally {
                    URL.revokeObjectURL(source);
                }
            }
        } catch { /* Keep a failed image isolated from the other gallery. */ }
        return false;
    }
    function request(image, url, current, priority=false, cancel) {
        return new Promise(done => {
            const job = {image,url,current,done,cancel};
            if (priority) queue.unshift(job);
            else queue.push(job);
            pump();
        });
    }
    function preview(post, observer, cancel, local=false) {
        const container = createEl('div',{className:'vc-post-preview'});
        const entries = local ? (post.collection_images || (post.cover ? [post.cover] : [])) :
            Array.from({length:post.image_count || 0}, (_,i)=>({
                path:'/feed-images/'+post.id+'/'+post.image_version+'/'+i+'/'
            }));
        if (!entries.length) {
            container.textContent = '—';
            return container;
        }
        container.classList.add('has-picture');
        const group = local ? '收藏图片' : '原帖图片';
        const title = group+' · '+(local ? post.matched_titles[0] : post.title);
        const label = entries.length+' 张';
        const current = () => !cancel.aborted && container.isConnected;
        const open = index => openImageViewer(entries,title,index);
        container.loadPreview = async () => {
            container.replaceChildren(createEl('span',{className:'vc-muted',text:'加载中…'}));
            let reason = '加载失败';
            for (let i=0; i<Math.min(entries.length,3) && current(); i++) {
                const image = createEl('img',{attrs:{alt:''}});
                let ok;
                if (local) {
                    // Local files never wait for the two remote download slots.
                    image.src = buildImageUrl(entries[i],'cover');
                    cancel.addEventListener('abort',()=>image.removeAttribute('src'),{once:true});
                    try { await image.decode(); ok = true; } catch { ok = false; }
                } else {
                    ok = await request(image,entries[i].path+'thumb',current,false,cancel);
                }
                if (!current()) return;
                if (ok === '繁忙') { reason = '暂时繁忙'; break; }
                if (ok !== true) continue;
                const button = createEl('button',{className:'movie-card-cover',attrs:{
                    type:'button','aria-label':'查看'+title+' · '+label
                }},[image,createEl('span',{text:label})]);
                button.onclick = ()=>open(i);
                container.replaceChildren(button);
                return;
            }
            if (!current()) return;
            const link = createEl('button',{className:'button is-small',attrs:{type:'button'},text:label});
            link.onclick = ()=>open(0);
            const retry = createEl('button',{className:'button is-small',attrs:{
                type:'button','aria-label':'重试'+group
            },text:'重试'});
            retry.onclick = container.loadPreview;
            container.replaceChildren(createEl('span',{className:'vc-muted',text:reason}),link,retry);
        };
        observer.observe(container);
        return container;
    }
    return {request, preview};
})();

const VCFeeds = (() => {
    const byId = id => document.getElementById(id);
    const el = (tag, className, ...children) => {
        const node = createEl(tag, { className });
        node.append(...children);
        return node;
    };
    const line = (...items) => el('div', 'vc-line', ...items);
    const note = text => el('p', 'vc-muted', text);
    const stamp = time => time ? new Date(time).toLocaleString('zh-CN', { hour12:false }) : '时间未知';
    const services = { emby:'Emby', jackett:'Jackett', thunder:'迅雷下载端', thunder_gateway:'迅雷网关' };
    const states = { collected:'已收藏', recommended:'推荐', unmatched:'未匹配', ambiguous:'待确认' };
    const input = (placeholder, value='', type='text') => createEl('input', {
        className:'input is-small', props:{ type, value, placeholder }, attrs:{'aria-label':placeholder}
    });
    const check = (name, value) => {
        const box = createEl('input', { props:{type:'checkbox', checked:Boolean(value)} });
        return el('label', '', box, name);
    };
    const select = (title, entries, initial='') => {
        const s = createEl('select', { attrs:{'aria-label':title} });
        for (const [value,text] of entries) s.append(new Option(text,value));
        if (initial !== '') s.value = initial;
        return el('span','select is-small',s);
    };
    const val = wrapper => wrapper.firstChild.value;
    const message = (where, text='', error=false) => {
        where.textContent = text;
        where.className = error ? 'vc-alert' : 'vc-muted';
        where.setAttribute('role','status');
    };
    async function request(name, data={}) {
        const result = await callApi(event_map[name], data);
        if (!result.success) throw new Error(result.message || '请求失败，请重试');
        return result;
    }
    function button(label, action, status, style='', onFinish=null) {
        const icon = { 'save-btn':'save-btn-icon', 'add-btn':'add-btn-icon' }[style];
        const children = icon ? [
            el('span','icon',createSpriteSvg(icon)),
            el('span','vc-action-label',label)
        ] : [];
        const btn = createActionButton({ className:'button is-small '+style, text:label, children });
        if (icon) btn.classList.add('vc-feed-action');
        btn.addEventListener('click', async () => {
            btn.disabled = true;
            try { await action(); }
            catch (err) { message(status, err.message, true); }
            finally { if (onFinish) onFinish(); else btn.disabled = false; }
        });
        return btn;
    }
    function grid(headers, className) {
        const body = el('tbody','');
        const heading = el('tr','',...headers.map(text=>el('th','',text)));
        const table = el('table','table is-fullwidth is-hoverable vc-grid '+className,el('thead','',heading),body);
        function fill(row,...values) {
            row.replaceChildren(...values.map((value,i)=>{
                const cell = el('td','',value);
                cell.dataset.label = headers[i];
                return cell;
            }));
        }
        return {table,body,fill};
    }

    async function connections(root) {
        const {services:entries} = await request('get_service_settings');
        const list = grid(['服务','服务地址与账号','配置来源','状态','操作'],'vc-services');
        root.replaceChildren(list.table);
        for (const config of entries) {
            const row = el('tr','');
            list.body.append(row);
            show(config);
            function show(item, editing=false, notice='') {
                const {name,revision} = item;
                const url = input('服务地址',item.url,'url');
                const account = input('用户名',item.username);
                const password = input(item.has_password?'留空保留原密码':'输入密码','','password');
                password.autocomplete = 'new-password';
                const enabled = check('启用',item.enabled);
                const clear = check('清空密码',false);
                const status = note(notice);
                const origin = {env:'环境变量',database:'系统设置',unset:'未配置'}[item.source];
                const fields = el('div','vc-fields',editing?url:item.url||'未配置');
                if (name==='emby') {
                    if (editing) fields.append(account,password,clear,note('更换服务器时请重新填写或清空密码。'));
                    else fields.append(note('用户名 '+(item.username||'未配置')+' · 密码'+(item.has_password?'已设置':'未设置')));
                    if (item.key_error) fields.append(el('p','vc-alert','密钥不可用，请重新填写密码。'));
                }
                async function save(reset) {
                    const data = {name,revision,reset};
                    if (!reset && clear.firstChild.checked && password.value) throw new Error('请取消清空密码，或留空新密码');
                    if (reset && !window.confirm('恢复该服务的部署配置？')) return;
                    if (!reset) Object.assign(data,{url:url.value.trim(),enabled:enabled.firstChild.checked});
                    if (name==='emby' && !reset) Object.assign(data,{
                        username:account.value.trim(),password:password.value,
                        password_action:clear.firstChild.checked?'clear':password.value?'replace':'keep'
                    });
                    await request('save_service_settings',data);
                    password.value = '';
                    await refreshServiceConfig(name);
                    const latest = await request('get_service_settings');
                    show(latest.services.find(s=>s.name===name),false,'已保存');
                }
                const actions = editing ? line(button('保存',()=>save(false),status,'is-primary'),
                    button('取消',()=>show(item),status)) : line(button('编辑',()=>show(item,true),status,'edit-btn'));
                if (!editing && item.source==='database') actions.append(button('恢复部署配置',()=>save(true),status));
                list.fill(row,services[name],fields,origin||'未配置',editing?enabled:item.enabled?'已启用':'未启用',
                    el('div','',actions,status));
                if (editing) url.focus();
            }
        }
    }

    async function sources(root) {
        const list = grid(['名称','订阅地址','间隔','最近成功采集','状态','操作'],'vc-sources');
        const status = note('');
        const rows = new Map();
        const importer = el('div','');
        let draft;
        let refreshSequence = 0;
        function fitSourceWindow() {
            const card = root.closest('.modal-card');
            if (!card || !card.offsetWidth) return;
            const box = card.getBoundingClientRect();
            if (box.right > innerWidth || box.left < 0)
                card.style.left = Math.max(0,(innerWidth-card.offsetWidth)/2)+'px';
            if (box.bottom > innerHeight || box.top < 0)
                card.style.top = Math.max(0,(innerHeight-card.offsetHeight)/2)+'px';
        }
        function show(row,f,editing=false,notice='') {
            row.classList.toggle('is-editing',editing);
            const name = input('来源名称',f.name);
            const url = input('订阅地址',f.url,'url');
            const minutes = input('采集间隔（分钟）',f.interval_minutes,'number');
            minutes.min = 1;
            minutes.max = 10080;
            const enabled = check('启用',f.enabled);
            const info = note(notice);
            async function save() {
                const {id} = await request('save_feed_source',{id:f.id,name:name.value,url:url.value.trim(),
                    interval_minutes:Number(minutes.value),enabled:enabled.firstChild.checked});
                if (!f.id) draft = null;
                rows.set(id,row);
                row.classList.remove('is-editing');
                await refresh(id);
            }
            function cancel() {
                if (f.id) show(row,f);
                else { row.remove(); draft = null; }
            }
            const actions = editing ? line(button('保存',save,info,'is-primary'),button('取消',cancel,info))
                : line(button('编辑',()=>show(row,f,true),info,'edit-btn'));
            if (!editing && f.enabled) actions.append(button('立即采集',async()=>{
                await request('request_feed_refresh',{id:f.id});
                message(info,'已排队，稍后刷新状态查看结果');
            },info));
            const state = el('div','',editing?enabled:f.enabled?'已启用':'已暂停');
            if (f.last_error) state.append(el('p','vc-alert',f.last_error));
            if (f.gap) {
                state.append(el('p','vc-gap-warning','采集记录可能不连续，请核对'),
                    note(f.gap_at ? '触发于 '+stamp(f.gap_at) : '触发时间未知'));
                if (!editing) actions.append(button('已核对',async()=>{
                    const {cleared} = await request('set_gap_reviewed',{id:f.id,revision:f.gap_revision});
                    await refresh(f.id,cleared?'已核对':'提醒已更新，请重新查看');
                },info));
            }
            list.fill(row,editing?name:f.name,editing?url:f.url,editing?minutes:f.interval_minutes+' 分钟',
                f.last_success?el('div','',stamp(f.last_success),note('新增 '+f.last_count+' 条')):'尚无',
                state,el('div','',actions,info));
            if (editing) name.focus();
        }
        async function refresh(savedId, notice='已保存') {
            const token = ++refreshSequence;
            const {sources:feeds} = await request('list_feed_sources');
            if (token!==refreshSequence) return;
            for (const f of feeds) {
                if (!rows.has(f.id)) {
                    const row = el('tr','');
                    list.body.append(row);
                    rows.set(f.id,row);
                }
                const row = rows.get(f.id);
                if (!row.classList.contains('is-editing')) show(row,f,false,savedId===f.id?notice:'');
            }
            if (feeds.length && !importer.firstChild) importer.append(importForm(feeds));
            else if (feeds.length) {
                const menu = importer.querySelector('select');
                const selected = menu.value;
                menu.replaceChildren(...feeds.map(f=>new Option(f.name,f.id)));
                menu.value = selected;
            }
            message(status,feeds.length?'':'请先新增订阅源，再导入历史。');
            requestAnimationFrame(fitSourceWindow);
        }
        function add() {
            if (draft) return draft.querySelector('input').focus();
            draft = el('tr','');
            list.body.prepend(draft);
            show(draft,{name:'',url:'',enabled:true,interval_minutes:10},true);
        }
        root.replaceChildren(line(button('新增订阅源',add,status,'add-btn'),
            button('刷新状态',()=>refresh(),status)),importer,status,list.table);
        await refresh();
    }
    function importForm(feeds) {
        const source = select('导入来源',feeds.map(f=>[f.id,f.name]));
        const file = createEl('input',{attrs:{type:'file',accept:'.txt','aria-label':'五字段 TXT'}});
        const info = note('');
        const confirmBox = line();
        const reset = () => { confirmBox.replaceChildren(); message(info); };
        source.onchange = file.onchange = reset;
        const preview = button('预览导入',async()=>{
            reset();
            const selected = file.files[0];
            if (!selected || selected.size>8000000) throw new Error('请选择 8 MB 以内的 UTF-8 TXT');
            const source_id = Number(val(source));
            const text = new TextDecoder('utf-8',{fatal:true}).decode(await selected.arrayBuffer());
            const result = await request('preview_history_import',{source_id,text});
            if (file.files[0]!==selected || Number(val(source))!==source_id) return;
            const bad = result.errors.length + result.conflicts;
            message(info,'新增 '+result.added+' · 重复 '+result.duplicates+' · 冲突 '+result.conflicts+
                ' · 错误 '+result.errors.length+' '+result.errors.slice(0,4).map(e=>'第 '+e.line+' 行 '+e.message).join('；'),bad);
            if (!bad) confirmBox.append(button('确认导入',async()=>{
                const saved = await request('confirm_history_import',{source_id,text,digest:result.digest});
                reset();
                message(info,'导入完成，新增 '+saved.added+' 条，重复 '+saved.duplicates+' 条');
            },info,'is-primary'));
        },info);
        return el('div','vc-import',el('strong','','导入 TXT'),note('UTF-8，Tab 分隔，首行：番号、原始标题、原帖链接、发布时间、文章ID。后两列可留空。'),
            line(source,file,preview),info,confirmBox);
    }
    async function renderHistory(root) {
        const {sources:feeds} = await request('list_feed_sources');
        const q = input('搜索原标题，例如 LTX','','search');
        q.classList.remove('is-small');
        q.maxLength = 256;
        const source = select('来源',[['','全部来源'],...feeds.map(f=>[f.id,f.name])]);
        const state = select('收藏状态',[['','全部收藏状态'],...Object.entries(states)]);
        const processed = select('处理状态',[['','全部处理状态'],['no','待处理'],['yes','已处理']]);
        const status = note('');
        const list = grid(['选择','番号','原帖图片','收藏图片','原标题','来源','发布时间','收藏状态','处理状态'],'vc-posts');
        const pager = el('div','vc-pager');
        const counter = el('div','vc-history-count');
        const all = check('选择本页',false);
        const done = button('标记已处理',()=>mark(true),status,'save-btn',sync);
        const undo = button('撤销标记',()=>mark(false),status,'',sync);
        let current = 1;
        let sequence = 0;
        let filters;
        let saving = false;
        const boxes = () => Array.from(list.body.querySelectorAll('input[type=checkbox]'));
        function sync() {
            const items = boxes();
            const count = items.filter(b=>b.checked).length;
            all.firstChild.checked = count>0 && count===items.length;
            all.firstChild.indeterminate = count>0 && count<items.length;
            all.firstChild.disabled = saving || !items.length;
            done.disabled = undo.disabled = saving || !count;
            items.forEach(b=>{ b.disabled = saving; });
        }
        let pageImages;
        const pictures = new IntersectionObserver(entries=>{
            for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                pictures.unobserve(entry.target);
                entry.target.loadPreview();
            }
        }, {root:root.closest('.modal-card-body'),rootMargin:'120px'});
        function postRow(post) {
            const row = el('tr','');
            const box = createEl('input',{props:{type:'checkbox'},dataset:{id:post.id},
                attrs:{'aria-label':'选择 '+post.title}});
            const link = createEl('a',{text:post.title,attrs:{target:'_blank',rel:'noopener noreferrer'}});
            if (/^https?:\/\//i.test(post.url)) link.href = post.url;
            const match = el('div',post.collection==='collected'?'vc-marked':'',states[post.collection]);
            if (post.matched_titles.length) match.append(note(post.matched_titles.join('、')));
            list.fill(row,box,post.code||'未解析',
                FeedPictures.preview(post,pictures,pageImages.signal),
                FeedPictures.preview(post,pictures,pageImages.signal,true),
                link,post.source_name,stamp(post.published_at),match,
                el('span',post.processed?'vc-marked':'vc-muted',post.processed?'已处理':'待处理'));
            return row;
        }
        async function load(page=1,refresh=true) {
            const token = ++sequence;
            if (refresh) filters = {query:q.value,source_id:Number(val(source))||undefined,
                collection:val(state),processed:val(processed)};
            message(status,'正在核对收藏…');
            pageImages?.abort();
            pageImages = new AbortController();
            pictures.disconnect();
            list.body.replaceChildren();
            pager.replaceChildren();
            sync();
            counter.textContent = '';
            root.closest('.modal-card-body').scrollTop = 0;
            try {
                const {posts,total} = await request('search_history',{...filters,page});
                if (token!==sequence) return;
                const pages = Math.ceil(total/20);
                if (page>1 && !posts.length) return load(Math.max(1,pages),false);
                current = page;
                counter.replaceChildren(createResultsCountSummary(total,'篇'));
                message(status,!feeds.length?'请在设置 → 订阅管理中添加来源，或导入 TXT。':
                    !total?'当前条件下没有记录。':'');
                list.body.replaceChildren(...posts.map(postRow));
                if (pages>1) renderPagination(pager,page,pages);
                sync();
            } catch (err) {
                if (token===sequence) message(status,'收藏状态未知 · '+err.message,true);
            }
        }
        pager.onclick = e=>{
            const a = e.target.closest('[data-action="change-page"]');
            if (a && !a.hasAttribute('disabled')) load(Number(a.dataset.page),false);
        };
        all.onchange = () => {
            boxes().forEach(box=>{box.checked=all.firstChild.checked;});
            sync();
        };
        list.body.onchange = sync;
        async function mark(flag) {
            const post_ids = boxes().filter(box=>box.checked).map(box=>Number(box.dataset.id));
            if (!post_ids.length || saving) return;
            saving = true;
            sync();
            try {
                await request('set_processed',{post_ids,processed:flag});
                await load(current,false);
            } finally {
                saving = false;
            }
        }
        const search = button('搜索',()=>load(),status,'is-info search-btn');
        search.classList.remove('is-small');
        search.prepend(el('span','icon',createSpriteSvg('search-btn-icon')));
        q.onkeydown = e => { if (e.key==='Enter' && !e.isComposing) load(); };
        for (const sel of [source,state,processed]) sel.onchange = ()=>load();
        const field = el('div','field has-addons',el('div','control is-expanded',q),el('div','control',search));
        root.replaceChildren(el('div','sticky-search',field,line(source,state,processed),
            line(counter,all,done,undo),status),el('div','scroll-content',list.table,pager));
        await load();
    }
    async function render(id, fn) {
        const root = byId(id);
        root.replaceChildren(note('正在读取…'));
        try { await fn(root); }
        catch (err) { root.replaceChildren(el('p','vc-alert',err.message)); }
    }
    document.addEventListener('click',e=>{
        const tab = e.target.closest('.settings-tabs [data-tab]')?.dataset.tab;
        if (tab==='connections') render('connectionsSettings',connections);
        if (tab==='feeds') render('feedsSettings',sources);
    });
    return {
        history() {
            if (ModalManager.minimizedModals.has('historyModal')) return ModalManager.restoreModal('historyModal');
            ModalManager.open('historyModal');
            render('vc-history',renderHistory);
        }
    };
})();
