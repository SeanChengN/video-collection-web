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
    const states = { collected:'已收藏', unmatched:'未匹配', ambiguous:'待确认', unknown:'未知' };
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
    function button(label, action, status, style='') {
        const btn = el('button','button is-small '+style,label);
        btn.type = 'button';
        btn.addEventListener('click', async () => {
            btn.disabled = true;
            try { await action(); }
            catch (err) { message(status, err.message, true); }
            finally { btn.disabled = false; }
        });
        return btn;
    }
    function section(title, ...body) {
        return el('details','',el('summary','',title),...body);
    }
    async function connections(root) {
        const {services:entries} = await request('get_service_settings');
        root.replaceChildren(note('按服务保存，未接管的配置继续沿用环境变量。'));
        for (const config of entries) {
            const {name,revision} = config;
            const url = input('服务地址',config.url,'url');
            const account = input('用户名',config.username);
            const password = input(config.has_password?'已保存，留空保留':'输入密码','','password');
            password.autocomplete = 'new-password';
            const enabled = check('启用',config.enabled);
            const clear = check('清空密码',false);
            const status = note('');
            const origin = {env:'环境变量',database:'系统设置',unset:'未配置'}[config.source] || '未配置';
            const block = section(services[name]+' · '+origin+(config.enabled?'':' · 未启用'),line(url,enabled));
            if (name === 'emby') {
                block.append(line(account,password,clear),note('更换服务器时需重新填写或清空密码。'));
                if (config.key_error) block.append(el('p','vc-alert','密钥不可用，请重新填写密码。'));
            }
            async function save(reset) {
                const data = {name,revision,reset};
                if (!reset && clear.firstChild.checked && password.value) throw new Error('请取消清空密码，或留空新密码');
                if (reset && !window.confirm('恢复该服务的部署配置？')) return;
                if (!reset) Object.assign(data,{url:url.value.trim(),enabled:enabled.firstChild.checked});
                if (name === 'emby' && !reset) Object.assign(data,{
                    username:account.value.trim(), password:password.value,
                    password_action:clear.firstChild.checked?'clear':password.value?'replace':'keep'
                });
                await request('save_service_settings',data);
                password.value = '';
                serviceConfig = (await request('get_services_config')).data;
                await connections(root);
                root.prepend(note(services[name]+' 设置已更新'));
            }
            const actions = line(button('保存',()=>save(false),status,'is-primary'));
            if (config.source === 'database') actions.append(button('恢复部署配置',()=>save(true),status));
            block.append(actions,status);
            root.append(block);
        }
    }
    async function sources(root) {
        const [{sources:feeds},{keywords}] = await Promise.all([
            request('list_feed_sources'),request('list_version_keywords')
        ]);
        const status = note('');
        const reload = async text => { await sources(root); root.prepend(note(text)); };
        root.replaceChildren(line(el('strong','','RSSHub 订阅源'),
            button('刷新状态',()=>sources(root),status)),status);
        for (const f of [...feeds,{name:'',url:'',enabled:true,interval_minutes:10}]) {
            const name = input('来源名称',f.name);
            const url = input('订阅地址',f.url,'url');
            const minutes = input('采集间隔',f.interval_minutes,'number');
            minutes.classList.add('vc-num');
            const enabled = check('启用',f.enabled);
            const info = note('');
            const actions = line(button(f.id?'保存':'添加来源',async()=>{
                await request('save_feed_source',{id:f.id,name:name.value,url:url.value.trim(),
                    interval_minutes:Number(minutes.value),enabled:enabled.firstChild.checked});
                await reload('订阅源已保存');
            },info,'is-primary'));
            if (f.id && f.enabled) actions.append(button('立即采集',async()=>{
                await request('request_feed_refresh',{id:f.id});
                message(info,'已排队，稍后刷新状态查看结果');
            },info));
            const block = section(f.id ? f.name+' · '+(f.enabled?f.interval_minutes+' 分钟':'已暂停'):'＋ 添加订阅源',
                line(name,enabled),line(url),line('每',minutes,'分钟采集一次'),actions,info);
            if (!feeds.length) block.open = true;
            root.append(block);
            if (f.id) root.append(note('上次成功 '+(f.last_success?stamp(f.last_success):'尚无')+' · 新增 '+f.last_count+' 条'));
            if (f.last_error || f.gap) root.append(el('p','vc-alert',f.last_error||'检测到历史窗口无重叠，请核对并补录'));
        }
        const word = input('新版本关键词');
        const tags = line();
        const toggle = async (keyword,enabled,id) => {
            await request('save_version_keyword',{keyword,enabled,id});
            await reload('版本关键词已更新');
        };
        for (const k of keywords) tags.append(button(k.keyword+(k.enabled?' · 停用':' · 启用'),
            ()=>toggle(k.keyword,!k.enabled,k.id),status,k.enabled?'is-info is-light':''));
        root.append(line(el('strong','','版本关键词')),tags,
            line(word,button('添加关键词',()=>toggle(word.value,true),status)));
        if (feeds.length) root.append(importForm(feeds));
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
        return section('从 TXT 补录历史',note('UTF-8，Tab 分隔，首行：番号、原始标题、原帖链接、发布时间、文章ID。后两列可留空。'),
            line(source,file,preview),info,confirmBox);
    }
    function pager(page, total, go, status) {
        const pages = Math.ceil(total/20);
        const bar = line();
        bar.classList.add('vc-pager');
        if (page>1) bar.append(button('上一页',()=>go(page-1),status));
        if (pages>1) bar.append(page+' / '+pages);
        if (page<pages) bar.append(button('下一页',()=>go(page+1),status));
        return bar;
    }
    function row(group, filters, status) {
        const body = el('div','');
        const details = el('div','vc-group');
        async function expand(page) {
            const {posts,total} = await request('list_history_posts',{...filters,code:group.code,page});
            body.replaceChildren();
            for (const p of posts) {
                const link = createEl('a',{text:p.title,attrs:{target:'_blank',rel:'noopener noreferrer'}});
                if (/^https?:\/\//i.test(p.url)) link.href = p.url;
                body.append(el('div','vc-post',link,note(p.source_name+' · '+stamp(p.published_at))));
            }
            body.append(pager(page,total,expand,status));
        }
        const open = button((group.code||'未解析')+'  ›',async()=>{
            if (body.childNodes.length) body.replaceChildren();
            else await expand(1);
        },status,'is-text vc-code');
        const state = el('span','tag '+(group.collection==='collected'?'is-success is-light':''),
            states[group.collection]);
        const head = line(open,state,note(group.count+' 篇 · '+stamp(group.latest)));
        for (const v of group.versions) {
            const label = check(v.keyword+(v.processed?' · 已处理':' · 待处理'),false);
            const box = label.firstChild;
            box.disabled = !v.id || !group.code || group.multiple;
            box.dataset.code = group.code;
            box.dataset.version = v.id;
            label.className = 'vc-pill'+(v.processed?' vc-marked':'');
            head.append(label);
        }
        details.append(head);
        if (group.matched_titles.length) details.append(note('收藏标题 · '+group.matched_titles.join('、')));
        details.append(body);
        return details;
    }
    async function renderHistory(root) {
        const [{sources:feeds},{keywords}] = await Promise.all([
            request('list_feed_sources'),request('list_version_keywords')
        ]);
        const q = input('搜索标题，例如 LTX','','search');
        const source = select('来源',[['','全部来源'],...feeds.map(f=>[f.id,f.name])]);
        const version = select('版本',[['','全部版本'],...keywords.filter(k=>k.enabled).map(k=>[k.id,k.keyword])]);
        const state = select('收藏状态',[['','全部收藏状态'],...Object.entries(states)]);
        const processed = select('处理状态',[['','全部处理状态'],['no','待处理'],['yes','已处理']]);
        const status = note('');
        const rows = el('div','');
        const counter = el('strong','','');
        const all = check('选择本页',false);
        let current = 1;
        let sequence = 0;
        let filters;
        async function load(page=1,refresh=true) {
            const token = ++sequence;
            if (refresh) filters = {query:q.value,source_id:Number(val(source))||undefined,
                version_id:Number(val(version))||undefined,collection:val(state),processed:val(processed)};
            message(status,'正在核对收藏…');
            all.firstChild.checked = false;
            rows.replaceChildren();
            counter.textContent = '';
            try {
                const {groups,total} = await request('search_history',{...filters,page});
                if (token!==sequence) return;
                if (page>1 && !groups.length) return load(Math.max(1,Math.ceil(total/20)),false);
                current = page;
                counter.textContent = total+' 组';
                message(status,!feeds.length?'请在设置 → 订阅管理中添加来源，或导入 TXT。':
                    !total?'当前条件下没有记录。':'点击番号查看原帖，勾选具体版本后可批量操作。');
                rows.replaceChildren(...groups.map(g=>row(g,filters,status)),
                    pager(page,total,p=>load(p,false),status));
            } catch (err) {
                if (token===sequence) message(status,'收藏状态未知 · '+err.message,true);
            }
        }
        all.onchange = () => rows.querySelectorAll('input:enabled').forEach(box=>{box.checked=all.firstChild.checked;});
        async function mark(flag) {
            const items = Array.from(rows.querySelectorAll('input:enabled:checked'),
                box=>({code:box.dataset.code,version_id:Number(box.dataset.version)}));
            if (!items.length) throw new Error('请先勾选要处理的版本');
            await request('set_processed',{items,processed:flag});
            await load(current,false);
        }
        q.onkeydown = e => { if (e.key==='Enter' && !e.isComposing) load(); };
        for (const sel of [source,version,state,processed]) sel.onchange = ()=>load();
        root.replaceChildren(el('div','vc-options',line(q,button('搜索',()=>load(),status,'is-primary')),
            line(source,version,state,processed)),line(counter,all,button('标记已处理',()=>mark(true),status,'is-primary'),
                button('撤销标记',()=>mark(false),status)),status,rows);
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
        },
        gateway() {
            if (ModalManager.minimizedModals.has('gatewayModal')) return ModalManager.restoreModal('gatewayModal');
            ModalManager.open('gatewayModal');
            const panel = byId('gatewayModal').querySelector('section');
            const frame = panel.querySelector('iframe');
            panel.querySelector('.vc-muted')?.remove();
            const enabled = serviceConfig.services?.thunder_gateway;
            if (enabled === false) panel.prepend(note('请先在设置 → 服务连接中配置并启用迅雷网关。'));
            frame.hidden = enabled === false;
            panel.querySelector('a').hidden = frame.hidden;
            frame.src = frame.hidden ? 'about:blank' : '/services/thunder_gateway';
        }
    };
})();
