const VC_THEME_STORAGE_KEY = 'vc-theme';
const VC_THEME_VALUES = ['light', 'dark'];

function normalizeVcTheme(theme) {
    return VC_THEME_VALUES.includes(theme) ? theme : 'light';
}

function readStoredVcTheme() {
    try {
        return normalizeVcTheme(window.localStorage.getItem(VC_THEME_STORAGE_KEY));
    } catch (error) {
        return 'light';
    }
}

function syncVcThemeControls(theme) {
    document.querySelectorAll('[data-theme-choice]').forEach(button => {
        const isActive = button.dataset.themeChoice === theme;
        button.classList.toggle('is-info', isActive);
        button.classList.toggle('is-light', !isActive);
        button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
    document.querySelectorAll('[data-theme-switch]').forEach(input => {
        input.checked = theme === 'light';
        input.setAttribute('aria-checked', input.checked ? 'true' : 'false');
    });
}

function applyVcTheme(theme) {
    const normalizedTheme = normalizeVcTheme(theme);
    document.documentElement.dataset.theme = normalizedTheme;
    syncVcThemeControls(normalizedTheme);
    return normalizedTheme;
}

function setVcTheme(theme) {
    const normalizedTheme = applyVcTheme(theme);
    try {
        window.localStorage.setItem(VC_THEME_STORAGE_KEY, normalizedTheme);
    } catch (error) {
        // Ignore storage failures; the current document still gets the theme.
    }
    return normalizedTheme;
}

function initializeVcTheme() {
    applyVcTheme(document.documentElement.dataset.theme || readStoredVcTheme());

    document.addEventListener('click', event => {
        const button = event.target.closest('[data-theme-choice]');
        if (!button) return;
        event.preventDefault();
        setVcTheme(button.dataset.themeChoice);
    });

    document.addEventListener('change', event => {
        const input = event.target.closest('[data-theme-switch]');
        if (!input) return;
        setVcTheme(input.checked ? 'light' : 'dark');
    });
}

document.addEventListener('DOMContentLoaded', initializeVcTheme);
window.setVcTheme = setVcTheme;
// 全局错误处理
window.onerror = function(msg, url, lineNo, columnNo, error) {
    console.error('Error: ', msg, '\nURL: ', url, '\nLine: ', lineNo, '\nColumn: ', columnNo, '\nError object: ', error);
    return false;
};

// API 请求错误处理封装
async function safeApiFetch(url, options = {}) {
    try {
        const response = await fetch(url, options);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        return await response.json();
    } catch (error) {
        console.error('API request failed:', error);
        throw error;
    }
}

// 缓存优化
const cache = new Map();

async function cachedFetch(url, options = {}) {
    const cacheKey = url + JSON.stringify(options);
    if (cache.has(cacheKey)) {
        return cache.get(cacheKey);
    }
    
    const response = await safeApiFetch(url, options);
    cache.set(cacheKey, response);
    return response;
}

const UI_MESSAGE_TRANSLATIONS = new Map([
    ['Request failed', '请求失败。'],
    ['Unauthorized', '未授权访问。'],
    ['Invalid CSRF token', '请求验证无效，请刷新页面后重试。'],
    ['Invalid API payload', '请求数据无效。'],
    ['Invalid event payload', '操作数据无效。'],
    ['Movie title is required', '电影名称不能为空。'],
    ['No exact Emby match. Search and select the correct movie.', '未找到完全匹配的 Emby 电影，请搜索并选择正确的电影。'],
    ['The selected Emby movie no longer exists', '所选 Emby 电影已不存在。'],
    ['Selected Emby movie is unavailable', '所选 Emby 电影当前不可用。'],
    ['Emby authentication or permission validation failed', 'Emby 登录或访问权限验证失败。'],
    ['Emby service is temporarily unavailable', 'Emby 服务暂时不可用。'],
    ['Movie was not found', '未找到该电影记录。'],
    ['Invalid movie link', '电影关联信息无效。'],
    ['Emby playback could not be recovered', 'Emby 播放恢复失败。'],
    ['The linked Emby item is available, but playback failed', '已绑定的 Emby 条目可用，但播放失败。'],
    ['No matching Emby movie was found', '未找到匹配的 Emby 电影。'],
    ['Emby playback failed', 'Emby 播放失败。'],
    ['Unable to link the Emby movie', '无法绑定 Emby 电影。'],
    ['Unable to resolve Emby playback', '无法获取 Emby 播放信息。'],
    ['Unable to start Emby playback', '无法启动 Emby 播放。'],
    ['Emby search failed', 'Emby 搜索失败。'],
    ['WTL service is reachable', 'WTL 服务在线。'],
    ['WTL status check failed', 'WTL 服务状态检测失败。'],
    ['Search query is required', '请输入搜索内容。'],
    ['Unsupported external image URL', '不支持该外部图片地址。'],
    ['External image fetch failed', '外部图片获取失败。'],
    ['Invalid video directory', '视频目录无效。'],
    ['Video directory is not available', '视频目录不可用。'],
    ['Video deletion requires confirmation', '请确认后再删除视频文件。'],
    ['Invalid video file path', '视频文件路径无效。'],
    ['Video file was not found', '未找到视频文件。'],
    ['Unable to delete video file', '无法删除视频文件。'],
    ['Invalid capture timestamp', '截图时间戳无效。'],
    ['Invalid imported image data', '导入的图片数据无效。']
]);

function normalizeUiMessage(message, fallback = '操作失败。', options = {}) {
    const { preserveUnknown = false } = options;
    const original = String(message ?? '').trim();
    if (!original) return fallback;

    const translated = UI_MESSAGE_TRANSLATIONS.get(original);
    if (translated) return translated;

    const httpStatus = /^HTTP error! status:\s*(\d+)$/i.exec(original);
    if (httpStatus) return `请求失败（HTTP ${httpStatus[1]}）。`;

    const oversizedUpload = /^Uploaded file is too large\. Max size is (\d+) MB\.$/i.exec(original);
    if (oversizedUpload) return `上传文件过大，最大允许 ${oversizedUpload[1]} MB。`;

    const embySearchFailure = /^Emby search failed: HTTP (\d+)$/i.exec(original);
    if (embySearchFailure) return `Emby 搜索失败（HTTP ${embySearchFailure[1]}）。`;

    const wtlStatusFailure = /^WTL service returned HTTP (\d+)$/i.exec(original);
    if (wtlStatusFailure) return `WTL 服务状态检测失败（HTTP ${wtlStatusFailure[1]}）。`;

    const externalImageFailure = /^External image fetch failed: HTTP (\d+)$/i.exec(original);
    if (externalImageFailure) return `外部图片获取失败（HTTP ${externalImageFailure[1]}）。`;

    if (/^Method .+ is not allowed for event \d+$/i.test(original)) {
        return '当前操作不被允许。';
    }

    if (/[A-Za-z]/.test(original) && !/[\u4E00-\u9FFF]/.test(original)) {
        console.warn('未翻译的界面提示：', original);
        return preserveUnknown ? original : fallback;
    }

    return original;
}


// 图片懒加载观察器
function clearElement(element) {
    if (!element) return;
    while (element.firstChild) {
        element.removeChild(element.firstChild);
    }
}

function appendChildren(parent, children = []) {
    children.forEach(child => {
        if (child === null || child === undefined || child === false) return;
        parent.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    });
    return parent;
}

function createEl(tagName, options = {}, children = []) {
    const element = document.createElement(tagName);
    const {
        className,
        text,
        attrs = {},
        dataset = {},
        props = {}
    } = options;

    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    Object.entries(attrs).forEach(([name, value]) => {
        if (value === false || value === null || value === undefined) return;
        if (value === true) {
            element.setAttribute(name, '');
        } else {
            element.setAttribute(name, String(value));
        }
    });
    Object.entries(dataset).forEach(([name, value]) => {
        if (value !== null && value !== undefined) {
            element.dataset[name] = String(value);
        }
    });
    Object.entries(props).forEach(([name, value]) => {
        element[name] = value;
    });

    return appendChildren(element, children);
}

function createSpriteSvg(iconId, options = {}) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const {
        width = 14,
        height = 14,
        fill = 'currentColor',
        ariaLabel = ''
    } = options;

    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('fill', fill);
    svg.setAttribute('stroke', 'none');
    if (ariaLabel) {
        svg.setAttribute('aria-label', ariaLabel);
    }

    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `../static/sprite.svg#${iconId}`);
    svg.appendChild(use);
    return svg;
}

function createIconSpan(iconId, options = {}) {
    return createEl('span', { className: 'icon' }, [
        createSpriteSvg(iconId, options)
    ]);
}

function createActionButton({ className, text, action, dataset = {}, children = [] }) {
    const button = createEl('button', {
        className,
        attrs: { type: 'button' },
        dataset: { action, ...dataset }
    });

    if (children.length) {
        appendChildren(button, children);
    } else {
        button.appendChild(createEl('span', { text }));
    }
    return button;
}

function createNotification(type, message) {
    return createEl('div', {
        className: `notification is-${type}`,
        text: normalizeUiMessage(message, '操作提示。')
    });
}

function appendCaptureTimestampToUpload(formData, file) {
    const timestamp = Number(file?.captureTimestamp);
    if (Number.isFinite(timestamp) && timestamp >= 0) {
        formData.append('capture_timestamp', String(timestamp));
    }
}

function createResultsCountSummary(count, unitText, extraClassName = '') {
    const safeCount = Math.max(0, Number(count) || 0);
    const className = ['results-count-summary', extraClassName]
        .filter(Boolean)
        .join(' ');
    return createEl('div', {
        className,
        attrs: { role: 'status', 'aria-live': 'polite' },
        text: `共 ${safeCount} ${unitText}`
    });
}

function setNotification(container, type, message) {
    if (!container) return;
    clearElement(container);
    container.appendChild(createNotification(type, message));
}

function createStarsFragment(rating) {
    const fragment = document.createDocumentFragment();
    const safeRating = Number(rating) || 0;
    for (let i = 1; i <= 5; i++) {
        fragment.appendChild(createSpriteSvg('rating-star-icon', {
            width: 16,
            height: 16,
            fill: i <= safeRating ? getStarColor(safeRating) : '#d3d3d3',
            ariaLabel: '星级'
        }));
    }
    return fragment;
}

const IMAGE_LAZY_PLACEHOLDER = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const imageObserver = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries, observer) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                loadDeferredImage(entry.target);
                observer.unobserve(entry.target);
            }
        });
    }, {
        rootMargin: '240px 0px',
        threshold: 0.01
    })
    : null;

function loadDeferredImage(image) {
    if (!image?.dataset.src) return;
    if (!image.src || image.src === IMAGE_LAZY_PLACEHOLDER) {
        image.src = image.dataset.src;
    }
    delete image.dataset.src;
}

function prepareDeferredImage(image, source, { eager = false, fetchPriority = 'auto' } = {}) {
    if (!image || !source) return image;
    image.decoding = 'async';
    image.loading = eager ? 'eager' : 'lazy';
    image.fetchPriority = fetchPriority;
    if (eager || !imageObserver) {
        image.src = source;
        return image;
    }

    image.src = IMAGE_LAZY_PLACEHOLDER;
    image.dataset.src = source;
    imageObserver.observe(image);
    return image;
}

// alert弹窗封装
function showAlert(options = {}) {
    const {
        title = '提示',
        message = '',
        type = 'info', // success, error, warning, info
        confirmText = '确认',
        cancelText = '取消',
        showCancel = true,
        onConfirm = () => {},
        onCancel = () => {}
    } = options;

    const container = document.getElementById('alert-container');
    const icon = container.querySelector('.alert-icon');
    const iconSvg = icon.querySelector('svg use');
    const titleEl = container.querySelector('.alert-title');
    const messageEl = container.querySelector('.alert-message');
    const confirmBtn = container.querySelector('.confirm-btn');
    const cancelBtn = container.querySelector('.cancel-btn');

    // 设置图标类型样式
    icon.className = `alert-icon ${type}`;
    iconSvg.setAttribute('href', `../static/sprite.svg#alert-${type}-icon`);

    // 设置按钮样式
    confirmBtn.className = `confirm-btn ${type}`;
    
    // 设置内容
    titleEl.textContent = title;
    messageEl.textContent = normalizeUiMessage(message);
    confirmBtn.textContent = confirmText;
    cancelBtn.textContent = cancelText;
    
    // 显示/隐藏取消按钮
    cancelBtn.style.display = showCancel ? 'block' : 'none';
    
    // 绑定事件
    confirmBtn.onclick = () => {
        onConfirm();
        container.style.display = 'none';
    };
    
    cancelBtn.onclick = () => {
        onCancel();
        container.style.display = 'none';
    };

    // 显示alert
    container.style.display = 'flex';
}

// 模态框管理器
const ModalManager = {
    activeModals: new Map(),
    minimizedModals: new Set(),
    baseZIndex: 1000, // 基础层级值

    open(modalId) {
        const modal = document.getElementById(modalId);
        if (!modal) return;

        requestAnimationFrame(() => {
            const modalCard = modal.querySelector('.modal-card');
            const toolbarButton = this.getToolbarButton(modalId);

            // 如果窗口最小化状态，则直接还原窗口
            if (toolbarButton && this.minimizedModals.has(modalId)) {
                this.restoreModal(modalId);
                return;
            }

            // 获取所有模态框(包括最小化的)的最大z-index
            const allModals = document.querySelectorAll('.modal');
            const maxZIndex = Math.max(
                this.baseZIndex,
                ...Array.from(allModals).map(m => 
                    parseInt(window.getComputedStyle(m).zIndex) || 0
                )
            );

            // 计算并设置新窗口的z-index
            const newZIndex = maxZIndex + 10;
            modal.style.zIndex = newZIndex;
            modal.classList.add('is-active');

            // 重置模态框位置
            if (modalCard) {
                // 清除可能影响定位的样式
                modalCard.style.visibility = 'hidden';
                modalCard.style.position = 'absolute';
                modalCard.style.transform = 'none';
                modalCard.style.margin = '0';

                // 确保模态窗口内容可以滚动
                modalCard.style.maxHeight = '90vh';
                modalCard.style.overflowY = 'auto';

                // 计算窗口位置
                const viewportWidth = window.innerWidth;
                const viewportHeight = window.innerHeight;
                const modalWidth = modalCard.offsetWidth;
                const modalHeight = modalCard.offsetHeight;

                // 设置初始位置在屏幕中心
                modalCard.style.left = `${Math.max(0, (viewportWidth - modalWidth) / 2)}px`;
                modalCard.style.top = `${Math.max(0, (viewportHeight - modalHeight) / 2)}px`;
                modalCard.style.visibility = 'visible';                            
            }

            // 激活对应的工具栏按钮
            if (toolbarButton) {
                toolbarButton.classList.add('is-active');
            }

            this.activeModals.set(modalId, { 
                isMinimized: false,
                zIndex: newZIndex
            });
        });
    },

    // 最小化窗口
    minimize(modalId) {
        const modal = document.getElementById(modalId);
        const modalCard = modal.querySelector('.modal-card');
        const toolbarButton = this.getToolbarButton(modalId);
        
        if (modal && toolbarButton) {
            // 保存当前窗口位置和大小
            const rect = modalCard.getBoundingClientRect();
            this.activeModals.set(modalId, {
                isMinimized: true,
                rect: rect
            });

            // 获取工具栏按钮的位置
            const buttonRect = toolbarButton.getBoundingClientRect();
            
            // 使用 transform3d 触发 GPU 加速
            modalCard.style.transform = `translate3d(0, 0, 0)`;
            modalCard.classList.add('minimizing');
            
            requestAnimationFrame(() => {
                const scaleX = buttonRect.width / rect.width;
                const scaleY = buttonRect.height / rect.height;
                const translateX = buttonRect.left - rect.left;
                const translateY = buttonRect.top - rect.top;

                modalCard.style.transform = `translate3d(${translateX}px, ${translateY}px, 0) scale(${scaleX}, ${scaleY})`;
                modalCard.style.opacity = '0';
            });

            setTimeout(() => {
                modal.classList.remove('is-active');
                modalCard.classList.remove('minimizing');
                this.minimizedModals.add(modalId);
            }, 300);
        }
    },

    // 还原窗口
    restoreModal(modalId) {
        const modal = document.getElementById(modalId);
        const modalCard = modal.querySelector('.modal-card');
        const savedState = this.activeModals.get(modalId);
        
        if (modal && savedState && savedState.rect) {
            // 计算新的最高层级
            const allModals = document.querySelectorAll('.modal');
            const maxZIndex = Math.max(
                this.baseZIndex,
                ...Array.from(allModals).map(m => 
                    parseInt(window.getComputedStyle(m).zIndex) || 0
                )
            );
            const newZIndex = maxZIndex + 10;
            modal.style.zIndex = newZIndex;

            // 还原窗口动画
            modal.classList.add('is-active');
            modalCard.classList.add('minimizing');
            
            const toolbarButton = this.getToolbarButton(modalId);
            const buttonRect = toolbarButton.getBoundingClientRect();
            
            requestAnimationFrame(() => {
                modalCard.style.transform = `translate3d(${buttonRect.left - savedState.rect.left}px, ${buttonRect.top - savedState.rect.top}px, 0) scale(${buttonRect.width / savedState.rect.width}, ${buttonRect.height / savedState.rect.height})`;
                modalCard.style.opacity = '0';
                
                // 强制重排
                modalCard.offsetHeight;
                
                requestAnimationFrame(() => {
                    modalCard.style.transform = 'translate3d(0, 0, 0)';
                    modalCard.style.opacity = '1';
                });
            });

            setTimeout(() => {
                modalCard.classList.remove('minimizing');
                this.minimizedModals.delete(modalId);

                // 更新状态
                this.activeModals.set(modalId, {
                    isMinimized: false,
                    zIndex: newZIndex,
                    rect: savedState.rect  // 保留位置信息
                });
            }, 300);
        }
    },

    // 关闭窗口
    close(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) {
            modal.classList.remove('is-active');
            const toolbarButton = this.getToolbarButton(modalId);
            if (toolbarButton) {
                toolbarButton.classList.remove('is-active');
            }
        }
        this.activeModals.delete(modalId);
        this.minimizedModals.delete(modalId);
    },
    
    getToolbarButton(modalId) {
        // 获取对应的工具栏按钮
        return document.querySelector(`[data-toolbar-modal="${modalId}"]`);
    }
};

// 最小化模态框
function minimizeModal(modalId) {
    ModalManager.minimize(modalId);
}

const itemsPerPage = 9; // 每页显示9条
let currentPage = 1;
let totalPages = 0;
let searchResultTotal = 0;
function buildImageUrl(filename, variant = '') {
    const parts = String(filename || '')
        .trim()
        .split('/')
        .filter(part => part);
    if (parts.length === 0) {
        return '';
    }
    const imageUrl = `../images/${parts.map(part => encodeURIComponent(part)).join('/')}`;
    return variant ? `${imageUrl}?variant=${encodeURIComponent(variant)}` : imageUrl;
}
let allMovies = []; // 存储所有搜索结果

// 定义全局配置变量
let staticDelegatesInitialized = false;
let dynamicDelegatesInitialized = false;
function openStaticModalById(modalId) {
    const modalOpeners = {
        duplicateModal: openDuplicateModal,
        jackettModal: () => openServiceModal('jackettModal'),
        wtlModal: openWtlModal,
        thunderModal: () => openServiceModal('thunderModal'),
        gatewayModal: () => openServiceModal('gatewayModal'),
        historyModal: VCFeeds.history,
        embyModal: openEmbyModal,
        thumbnailModal: openThumbnailModal,
        settingsModal: openSettingsModal
    };
    const opener = modalOpeners[modalId];
    if (opener) {
        opener();
    }
}

function initStaticEventDelegates() {
    if (staticDelegatesInitialized) return;
    staticDelegatesInitialized = true;

    const actionHandlers = {
        'close-edit-modal': closeModal,
        'update-movie': updateMovie,
        'delete-movie': deleteMovie,
        'edit-movie-emby': handleEditMovieEmbyAction,
        'close-wtl-modal': closeWtlModal,
        'search-wtl': searchWtl,
        'clear-wtl-search-cache': clearWtlSearchCache,
        'refresh-wtl-status': refreshWtlStatus,
        'close-jackett-modal': closeJackettModal,
        'close-thunder-modal': closeThunderModal,
        'close-history-modal': () => ModalManager.close('historyModal'),
        'close-gateway-modal': () => ModalManager.close('gatewayModal'),
        'close-emby-modal': closeEmbyModal,
        'search-emby': searchEmby,
        'close-emby-player-modal': closeEmbyPlayerModal,
        'close-thumbnail-modal': closeThumbnailModal,
        'close-duplicate-modal': closeDuplicateModal,
        'check-duplicates': checkDuplicates,
        'close-settings-modal': closeSettingsModal,
        'add-new-tag': addNewTag,
        'add-new-rating': addNewRating,
        'close-image-viewer': closeImageViewer,
        'play-image-timecode': playImageCaptureInEmby,
        'exit-image-viewer-video': exitImageViewerVideoMode,
        'show-prev-image': showPrevImage,
        'show-next-image': showNextImage
    };

    document.addEventListener('click', event => {
        const actionElement = event.target.closest('[data-action]');
        if (!actionElement) return;

        const action = actionElement.dataset.action;
        if (action === 'open-modal') {
            event.preventDefault();
            openStaticModalById(actionElement.dataset.modalId);
            return;
        }

        if (action === 'minimize-modal') {
            event.preventDefault();
            minimizeModal(actionElement.dataset.modalId);
            return;
        }

        const handler = actionHandlers[action];
        if (!handler) return;

        event.preventDefault();
        handler();
    });
}

function initDynamicEventDelegates() {
    if (dynamicDelegatesInitialized) return;
    dynamicDelegatesInitialized = true;

    const settingsModal = document.getElementById('settingsModal');
    if (settingsModal) {
        settingsModal.addEventListener('click', event => {
            const actionElement = event.target.closest('[data-action]');
            if (!actionElement || !settingsModal.contains(actionElement)) return;

            const row = actionElement.closest('tr');
            switch (actionElement.dataset.action) {
                case 'start-setting-edit':
                    startEdit(actionElement);
                    break;
                case 'cancel-setting-edit':
                    cancelEdit(actionElement);
                    break;
                case 'save-tag':
                    saveTagEdit(actionElement, row ? row.dataset.name : '');
                    break;
                case 'save-rating':
                    saveRatingEdit(actionElement, row ? row.dataset.name : '');
                    break;
                case 'delete-tag':
                    deleteTag(actionElement);
                    break;
                case 'delete-rating-dimension':
                    deleteRatingDimension(actionElement);
                    break;
                case 'refresh-db-backups':
                    loadDatabaseBackups();
                    break;
                case 'create-db-backup':
                    createDatabaseBackup();
                    break;
                case 'restore-db-backup':
                    restoreDatabaseBackup(actionElement);
                    break;
                case 'delete-db-backup':
                    deleteDatabaseBackup(actionElement);
                    break;
            }
        });
    }

    const searchResults = document.getElementById('search-results');
    if (searchResults) {
        searchResults.addEventListener('click', event => {
            const actionElement = event.target.closest('[data-action]');
            if (!actionElement || !searchResults.contains(actionElement)) return;

            if (actionElement.dataset.action === 'edit-movie') {
                const index = Number(actionElement.dataset.movieIndex);
                if (Number.isInteger(index) && allMovies[index]) {
                    openModal(allMovies[index]);
                }
            }

            if (actionElement.dataset.action === 'play-movie-emby') {
                const index = Number(actionElement.dataset.movieIndex);
                if (Number.isInteger(index) && allMovies[index]) {
                    playMovieEmbyFromSearch(allMovies[index]);
                }
            }

            if (actionElement.dataset.action === 'open-image-viewer') {
                openImageViewer(actionElement.dataset.images || '', actionElement.dataset.title || '');
            }
        });

        searchResults.addEventListener('keydown', event => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            const actionElement = event.target.closest('[data-action="open-image-viewer"]');
            if (!actionElement || !searchResults.contains(actionElement)) return;
            event.preventDefault();
            openImageViewer(actionElement.dataset.images || '', actionElement.dataset.title || '');
        });
    }

    const pagination = document.getElementById('pagination');
    if (pagination) {
        pagination.addEventListener('click', event => {
            const pageElement = event.target.closest('[data-action="change-page"]');
            if (!pageElement || !pagination.contains(pageElement)) return;
            event.preventDefault();
            if (pageElement.hasAttribute('disabled') || pageElement.getAttribute('aria-disabled') === 'true') return;
            changePage(Number(pageElement.dataset.page));
        });
    }

    const duplicateTable = document.getElementById('duplicate-table');
    if (duplicateTable) {
        duplicateTable.addEventListener('click', event => {
            const copyButton = event.target.closest('[data-action="copy-extra"]');
            if (!copyButton || !duplicateTable.contains(copyButton)) return;
            copyToClipboard(copyButton.dataset.copyValue || '', copyButton);
        });
    }
}

// 窗口拖拽相关代码
let zIndexCounter = 1000;

function makeDraggable(modal) {
    const modalCard = modal.querySelector('.modal-card');
    const modalHead = modal.querySelector('.modal-card-head');
    let isDragging = false;
    let initialX;
    let initialY;
    let currentX;
    let currentY;
    let animationFrameId = null; // 用于requestAnimationFrame
    
    // 为整个模态框添加点击事件
    modal.addEventListener('mousedown', () => {
        zIndexCounter += 1;
        modal.style.zIndex = zIndexCounter;
        modalCard.style.zIndex = zIndexCounter;
    });

    function dragStart(e) {
        if (e.target.closest('.modal-card-controls')) {
            return; // 如果点击的是控制按钮，不启动拖拽
        }
        
        if (e.target === modalHead || e.target.closest('.modal-card-head')) {
            isDragging = true;
            
            // 获取当前位置
            const rect = modalCard.getBoundingClientRect();
            currentX = rect.left;
            currentY = rect.top;
            
            initialX = e.clientX - currentX;
            initialY = e.clientY - currentY;

            // 添加拖拽时的样式
            modalCard.classList.add('dragging');
            document.body.style.cursor = 'move';

            zIndexCounter += 1;
            modal.style.zIndex = zIndexCounter;
            modalCard.style.zIndex = zIndexCounter;
        }
    }

    function drag(e) {
        if (!isDragging) return;
        e.preventDefault();

        // 计算新位置
        const newX = e.clientX - initialX;
        const newY = e.clientY - initialY;

        // 保存当前位置
        currentX = newX;
        currentY = newY;

        // 使用 requestAnimationFrame 更新位置
        if (animationFrameId) {
            cancelAnimationFrame(animationFrameId);
        }

        animationFrameId = requestAnimationFrame(() => {
            modalCard.style.position = 'fixed'; // 使用 fixed 定位
            modalCard.style.left = `${newX}px`;
            modalCard.style.top = `${newY}px`;
        });
    }

    function dragEnd() {
        if (!isDragging) return;
        isDragging = false;

        // 清除拖拽时的样式
        document.body.style.cursor = '';
        modalCard.classList.remove('dragging');

        if (animationFrameId) {
            cancelAnimationFrame(animationFrameId);
            animationFrameId = null;
        }
    }
    
    // 鼠标事件不需要passive, 因为它们不会阻止默认行为
    modalHead.addEventListener('mousedown', dragStart);
    document.addEventListener('mousemove', drag);
    document.addEventListener('mouseup', dragEnd);

    // 清理函数
    return function cleanup() {
        modalHead.removeEventListener('mousedown', dragStart);
        document.removeEventListener('mousemove', drag);
        document.removeEventListener('mouseup', dragEnd);
        if (animationFrameId) {
            cancelAnimationFrame(animationFrameId);
        }
    };
}

// 为每个模态框添加拖拽功能
document.addEventListener('DOMContentLoaded', () => {
    const modals = [
        'duplicateModal',
        'jackettModal',
        'wtlModal',
        'thunderModal',
        'gatewayModal',
        'historyModal',
        'embyModal',
        'thumbnailModal',
        'embyPlayerModal',
        'editModal',
        'settingsModal',
        'imageViewerModal'
    ];
    
    modals.forEach(modalId => {
        const modal = document.getElementById(modalId);
        makeDraggable(modal);
    });
});
function openDuplicateModal() {
    if (ModalManager.minimizedModals.has('duplicateModal')) {
        ModalManager.restoreModal('duplicateModal');
    } else {
        ModalManager.open('duplicateModal');
    }
}

function closeDuplicateModal() {
    // 清空输入框
    document.getElementById('duplicate-input').value = '';
    // 清空结果区域
    const resultDiv = document.getElementById('check-result');
    clearElement(resultDiv);
    resultDiv.appendChild(createEl('span', { className: 'has-text-grey-light', text: '等待核对...' }));
    // 清空表格区域
    clearElement(document.getElementById('duplicate-table'));
    // 关闭模态框
    ModalManager.close('duplicateModal');
}

function setDuplicateInlineStatus(container, className, message) {
    clearElement(container);
    container.appendChild(createEl('span', { className, text: message }));
}

function renderDuplicateSummary(container, duplicateCount, newMovieCount) {
    clearElement(container);
    container.appendChild(createEl('div', { className: 'notification is-success' }, [
        createEl('p', { text: '核对完成！' }),
        createEl('p', {}, [
            '发现 ',
            createEl('strong', { text: String(duplicateCount) }),
            ' 个重复项'
        ]),
        createEl('p', {}, [
            '剩余 ',
            createEl('strong', { text: String(newMovieCount) }),
            ' 个未收录项'
        ])
    ]));
}

function createDuplicateCopyButton(value) {
    return createEl('button', {
        className: 'button is-small copy-btn',
        attrs: { type: 'button' },
        dataset: {
            action: 'copy-extra',
            copyValue: value
        }
    }, [
        createIconSpan('copy-btn-icon', {
            width: 20,
            height: 20,
            fill: '#888888',
            ariaLabel: '复制'
        })
    ]);
}

function createDuplicateMovieRow(movie, className = '') {
    const row = createEl('tr', { className });
    const title = movie.title || '';
    const matchedTitle = movie.matchedTitle || '';
    const extra = movie.extra || '';
    appendChildren(row, [
        createEl('td', { text: title, attrs: { title } }),
        createEl('td', { text: matchedTitle, attrs: { title: matchedTitle } }),
        createEl('td', { text: extra, attrs: { title: extra } }),
        createEl('td', {}, [createDuplicateCopyButton(extra)])
    ]);
    return row;
}

function renderDuplicateTable(container, newMovies, duplicateMovies) {
    clearElement(container);
    const table = createEl('table', { className: 'table is-fullwidth is-striped is-hoverable' });
    const colgroup = createEl('colgroup');
    ['15%', '15%', '62%', '8%'].forEach(width => {
        colgroup.appendChild(createEl('col', { attrs: { style: `width: ${width}` } }));
    });
    const headerRow = createEl('tr', {}, [
        createEl('th', { text: '电影名称' }),
        createEl('th', { text: '匹配名称' }),
        createEl('th', { text: '磁力链接' }),
        createEl('th', { text: '操作' })
    ]);
    const tbody = createEl('tbody');
    newMovies.forEach(movie => {
        tbody.appendChild(createDuplicateMovieRow(movie));
    });
    if (duplicateMovies.length > 0) {
        tbody.appendChild(createEl('tr', { className: 'duplicate-separator' }, [
            createEl('td', { text: '以下为重复项', attrs: { colspan: '4' } })
        ]));
        duplicateMovies.forEach(movie => {
            tbody.appendChild(createDuplicateMovieRow(movie, 'is-duplicate'));
        });
    }
    appendChildren(table, [
        colgroup,
        createEl('thead', {}, [headerRow]),
        tbody
    ]);
    container.appendChild(table);
}

function cloneButtonContents(button) {
    return Array.from(button.childNodes).map(node => node.cloneNode(true));
}

function restoreButtonContents(button, contents) {
    button.replaceChildren(...contents.map(node => node.cloneNode(true)));
}

function checkDuplicates() {
    const input = document.getElementById('duplicate-input');
    const resultDiv = document.getElementById('check-result');
    const tableDiv = document.getElementById('duplicate-table');
    const movies = input.value.split('\n').filter(line => line.trim());
    
    if (movies.length === 0) {
        setDuplicateInlineStatus(resultDiv, 'has-text-danger', '请输入电影列表');
        clearElement(tableDiv);
        return;
    }
    
    const button = document.querySelector('#duplicateModal .dupStart-btn');
    const originalButtonContent = cloneButtonContents(button);
    button.disabled = true;
    setDuplicateInlineStatus(resultDiv, 'has-text-info', '正在核对...');
    
    // 解析每行内容,分离电影名和其他信息
    const movieData = movies.map(line => {
        const parts = line.trim().split(' ');
        return {
            title: parts[0],
            extra: parts.slice(1).join(' ')
        };
    });

    callApi(event_map.check_duplicates, { titles: movieData.map(m => m.title) })
        .then(result => {
            if (result.success) {
                const duplicateCount = result.duplicates.length;
                const newMovies = movieData.filter(movie => 
                    !result.duplicates.includes(movie.title)
                ).map(movie => ({
                    ...movie,
                    matchedTitle: ''  // 非重复项无匹配名称
                }));

                const duplicateMovies = movieData
                .filter(movie => result.duplicates.includes(movie.title))
                .map(movie => ({
                    ...movie,
                    matchedTitle: result.matched_titles[movie.title] || movie.title
                }));

                renderDuplicateSummary(resultDiv, duplicateCount, newMovies.length);
                renderDuplicateTable(tableDiv, newMovies, duplicateMovies);
            }
        })
        .catch(error => {
            clearElement(resultDiv);
            resultDiv.appendChild(createEl('div', {
                className: 'notification is-danger is-light',
                text: '核对过程出错，请重试'
            }));
            showAlert({
                title: '核对失败',
                message: error.message || '核对过程出错',
                type: 'error',
                showCancel: false
            });
        })
        .finally(() => {
            restoreButtonContents(button, originalButtonContent);
            button.disabled = false;
        });
}

// 复制内容到剪贴板
async function copyToClipboard(text, button) {
    // 创建临时文本框
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);

    try {
        textarea.select();
        document.execCommand('copy');
        // 修改按钮显示成功
        button.replaceChildren(createIconSpan('copy-success-btn-icon', {
            width: 20,
            height: 20,
            fill: '#fff'
        }));
        button.classList.add('is-success'); // 添加成功样式
    } catch (err) {
        // 修改按钮显示失败
        button.replaceChildren(createIconSpan('copy-fail-btn-icon', {
            width: 20,
            height: 20,
            fill: '#fff'
        }));
        button.classList.add('is-danger'); // 添加失败样式
    }
    
    // 清理临时元素
    document.body.removeChild(textarea);
    
    // 复制按钮保持结果状态，直到列表刷新。
}
function openEmbyModal() {
    openServiceModal('embyModal');
}

function closeEmbyModal() {
    ModalManager.close('embyModal');
    clearEmbyModalState();
}

const EMBY_MODAL_DEFAULT_HEIGHT_RATIO = 0.3;
const EMBY_MODAL_MAX_HEIGHT_RATIO = 0.9;
let embySearchRequestId = 0;
let embyLinkSelectionContext = null;
let currentEmbyPlaybackContext = null;

function centerEmbyModal() {
    const modal = document.getElementById('embyModal');
    const modalCard = modal?.querySelector('.modal-card');
    if (!modalCard || !modal.classList.contains('is-active')) return;

    const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const modalWidth = modalCard.offsetWidth;
    const modalHeight = modalCard.offsetHeight;

    modalCard.style.left = `${Math.max(0, (viewportWidth - modalWidth) / 2)}px`;
    modalCard.style.top = `${Math.max(0, (viewportHeight - modalHeight) / 2)}px`;
}

function resetEmbyModalHeight() {
    const modal = document.getElementById('embyModal');
    const modalCard = modal?.querySelector('.modal-card');
    const modalBody = modal?.querySelector('.modal-card-body');
    if (!modalCard) return;

    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    modalCard.style.height = `${Math.round(viewportHeight * EMBY_MODAL_DEFAULT_HEIGHT_RATIO)}px`;
    modalCard.style.maxHeight = `${Math.round(viewportHeight * EMBY_MODAL_MAX_HEIGHT_RATIO)}px`;
    modalCard.style.overflow = 'hidden';
    modalCard.style.overflowY = 'hidden';
    if (modalBody) {
        modalBody.scrollTop = 0;
    }
    centerEmbyModal();
}

function clearEmbyModalState() {
    embySearchRequestId += 1;
    embyLinkSelectionContext = null;
    const input = document.getElementById('emby-search-input');
    const resultsDiv = document.getElementById('emby-results');
    const modalBody = document.querySelector('#embyModal .modal-card-body');

    if (input) {
        input.value = '';
    }
    if (resultsDiv) {
        clearElement(resultsDiv);
    }
    if (modalBody) {
        modalBody.scrollTop = 0;
    }
    resetEmbyModalHeight();
}

function resizeEmbyModalForResults() {
    const modal = document.getElementById('embyModal');
    const modalCard = modal?.querySelector('.modal-card');
    const modalHead = modal?.querySelector('.modal-card-head');
    const modalBody = modal?.querySelector('.modal-card-body');
    if (!modalCard || !modalHead || !modalBody) return;

    modalBody.scrollTop = 0;

    requestAnimationFrame(() => {
        const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
        const minHeight = Math.round(viewportHeight * EMBY_MODAL_DEFAULT_HEIGHT_RATIO);
        const maxHeight = Math.round(viewportHeight * EMBY_MODAL_MAX_HEIGHT_RATIO);
        const contentHeight = modalHead.offsetHeight + modalBody.scrollHeight;
        const targetHeight = Math.min(Math.max(contentHeight, minHeight), maxHeight);

        modalCard.style.height = `${targetHeight}px`;
        modalCard.style.maxHeight = `${maxHeight}px`;
        modalCard.style.overflow = 'hidden';
        modalCard.style.overflowY = 'hidden';
        centerEmbyModal();
    });
}

function rememberMovieEmbyLink(movieTitle, itemId) {
    const normalizedItemId = itemId || null;
    const movie = Array.isArray(allMovies)
        ? allMovies.find(candidate => candidate.title === movieTitle)
        : null;
    const movieChanged = Boolean(movie && movie.emby_item_id !== normalizedItemId);
    if (movieChanged) {
        movie.emby_item_id = normalizedItemId;
    }
    if (typeof syncEditMovieEmbyState === 'function') {
        syncEditMovieEmbyState(movieTitle, normalizedItemId, { preserveFeedback: true });
    }
    if (movieChanged && document.getElementById('search-results')) {
        displayCurrentPage();
    }
}

function releaseEmbyVideo(video) {
    if (!video) return;
    video.onerror = null;
    video.pause();
    video.removeAttribute('src');
    video.load();
}

function getEmbyPlaybackVideo(target) {
    return target === 'viewer'
        ? document.querySelector('#imageViewerModal .image-viewer-emby-video')
        : document.getElementById('emby-player-video');
}

function startEmbyPlayback(streamUrl, title, startTimestamp = 0, playbackContext = {}) {
    const target = playbackContext.target === 'viewer' ? 'viewer' : 'modal';
    const video = getEmbyPlaybackVideo(target);
    if (!video || !streamUrl) return;

    if (currentEmbyPlaybackContext?.video && currentEmbyPlaybackContext.video !== video) {
        releaseEmbyVideo(currentEmbyPlaybackContext.video);
    }
    if (target === 'viewer') {
        ModalManager.close('embyPlayerModal');
        enterImageViewerVideoMode();
    } else {
        if (currentEmbyPlaybackContext?.target === 'viewer') {
            leaveImageViewerVideoMode();
        }
        const modal = document.getElementById('embyPlayerModal');
        const titleElement = modal?.querySelector('.modal-card-title');
        if (titleElement) {
            titleElement.textContent = title ? `Emby: ${title}` : 'Emby 播放器';
        }
        ModalManager.open('embyPlayerModal');
    }

    const context = {
        target,
        video,
        movieTitle: playbackContext.movieTitle || '',
        itemId: playbackContext.itemId || '',
        startTimestamp: Math.max(0, Number(startTimestamp) || 0),
        recoveryAttempted: Boolean(playbackContext.recoveryAttempted)
    };
    currentEmbyPlaybackContext = context;
    releaseEmbyVideo(video);
    video.src = streamUrl;
    video.onerror = () => handleEmbyPlaybackError(context);
    video.addEventListener('loadedmetadata', () => {
        if (currentEmbyPlaybackContext !== context) return;
        if (context.startTimestamp > 0) {
            const duration = Number(video.duration);
            video.currentTime = Number.isFinite(duration)
                ? Math.min(context.startTimestamp, Math.max(0, duration))
                : context.startTimestamp;
        }
        video.play().catch(() => {});
    }, { once: true });
}

function openEmbyPlayer(streamUrl, title, startTimestamp = 0, playbackContext = {}) {
    startEmbyPlayback(streamUrl, title, startTimestamp, {
        ...playbackContext,
        target: playbackContext.target || 'modal'
    });
}

function openImageViewerEmbyPlayer(streamUrl, title, startTimestamp = 0, playbackContext = {}) {
    startEmbyPlayback(streamUrl, title, startTimestamp, {
        ...playbackContext,
        target: 'viewer'
    });
}

function closeEmbyPlayerModal() {
    const video = document.getElementById('emby-player-video');
    releaseEmbyVideo(video);
    if (currentEmbyPlaybackContext?.target === 'modal') {
        currentEmbyPlaybackContext = null;
    }
    ModalManager.close('embyPlayerModal');
}

async function handleEmbyPlaybackError(context) {
    if (currentEmbyPlaybackContext !== context || !context.movieTitle || context.recoveryAttempted) {
        return;
    }
    context.recoveryAttempted = true;
    try {
        const result = await callApi(event_map.resolve_movie_emby_playback, {
            title: context.movieTitle,
            refresh: true
        });
        if (!result.success) {
            throw new Error(result.message || 'Emby 播放恢复失败。');
        }
        const data = result.data || {};
        if (data.status === 'linked' && data.playback?.streamUrl) {
            if (data.playback.id === context.itemId) {
                throw new Error('已绑定的 Emby 条目可用，但播放失败。');
            }
            rememberMovieEmbyLink(context.movieTitle, data.playback.id);
            startEmbyPlayback(data.playback.streamUrl, data.playback.name || context.movieTitle, context.startTimestamp, {
                target: context.target,
                movieTitle: context.movieTitle,
                itemId: data.playback.id,
                recoveryAttempted: true
            });
            return;
        }
        if (data.status === 'candidates') {
            rememberMovieEmbyLink(context.movieTitle, null);
            if (context.target === 'viewer') {
                exitImageViewerVideoMode();
            } else {
                closeEmbyPlayerModal();
            }
            openEmbyLinkSelection(context.movieTitle, context.startTimestamp, data.candidates || [], {
                playbackTarget: context.target
            });
            return;
        }
        throw new Error('未找到匹配的 Emby 电影。');
    } catch (error) {
        showAlert({
            title: 'Emby',
            message: error.message || 'Emby 播放失败。',
            type: 'warning',
            showCancel: false
        });
    }
}

function openEmbyLinkSelection(movieTitle, startTimestamp, candidates = [], options = {}) {
    embyLinkSelectionContext = {
        movieTitle,
        startTimestamp: Math.max(0, Number(startTimestamp) || 0),
        playbackTarget: options.playbackTarget === 'viewer' ? 'viewer' : 'modal',
        linkMode: options.linkMode === 'save-only' ? 'save-only' : 'play'
    };
    openEmbyModal();
    const input = document.getElementById('emby-search-input');
    if (input) input.value = movieTitle;
    renderEmbyLinkCandidates(candidates);
}

function renderEmbyLinkCandidates(candidates) {
    const resultsDiv = document.getElementById('emby-results');
    if (!resultsDiv) return;
    if (!candidates.length) {
        setNotification(resultsDiv, 'info', '未找到完全匹配的 Emby 电影，请搜索并选择正确的电影。');
        resizeEmbyModalForResults();
        return;
    }

    const fragment = document.createDocumentFragment();
    fragment.appendChild(createResultsCountSummary(candidates.length, '个候选', 'emby-results-count'));
    const container = createEl('div', { className: 'columns is-multiline' });
    candidates.forEach(movie => {
        const movieName = movie.name || '';
        const imageUrl = movie.imageUrl || '';
        const column = createEl('div', { className: 'column emby-result-column' });
        const card = createEl('div', {
            className: 'card movie-card emby-playable-card emby-link-candidate',
            attrs: { role: 'button', tabindex: '0', 'aria-label': `关联 ${movieName}` }
        }, [
            createEl('div', { className: 'card-image' }, [
                createEl('figure', { className: 'image is-2by3' }, [
                    createEl('img', {
                        attrs: { alt: movieName, src: IMAGE_LAZY_PLACEHOLDER },
                        dataset: { src: imageUrl }
                    }),
                    createEl('div', { className: 'runtime-badge', text: formatRuntime(movie.runtimeTicks) })
                ])
            ]),
            createEl('div', { className: 'card-content fixed-height emby-card-content' }, [
                createEl('p', { className: 'title is-6 movie-title', text: movieName })
            ])
        ]);
        const selectCandidate = () => linkMovieEmby(movie);
        card.addEventListener('click', selectCandidate);
        card.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                selectCandidate();
            }
        });
        prepareDeferredImage(card.querySelector('img'), imageUrl);
        column.appendChild(card);
        container.appendChild(column);
    });
    fragment.appendChild(container);
    clearElement(resultsDiv);
    resultsDiv.appendChild(fragment);
    resizeEmbyModalForResults();
}

async function linkMovieEmby(movie) {
    const context = embyLinkSelectionContext;
    if (!context || !movie?.id) return;
    try {
        const result = await callApi(event_map.link_movie_emby, {
            title: context.movieTitle,
            emby_item_id: movie.id
        });
        if (!result.success || !result.data?.playback?.streamUrl) {
            throw new Error(result.message || '无法绑定 Emby 电影。');
        }
        const playback = result.data.playback;
        const startTimestamp = context.startTimestamp;
        const playbackTarget = context.playbackTarget;
        const saveOnly = context.linkMode === 'save-only';
        rememberMovieEmbyLink(context.movieTitle, playback.id);
        closeEmbyModal();
        if (saveOnly) {
            setEditMovieEmbyFeedback('绑定成功', 'success');
            return;
        }
        startEmbyPlayback(playback.streamUrl, playback.name || context.movieTitle, startTimestamp, {
            target: playbackTarget,
            movieTitle: context.movieTitle,
            itemId: playback.id
        });
    } catch (error) {
        showAlert({
            title: 'Emby',
            message: error.message || '无法绑定 Emby 电影。',
            type: 'error',
            showCancel: false
        });
    }
}

async function handleEditMovieEmbyAction() {
    const modal = document.getElementById('editModal');
    const title = document.getElementById('edit-title')?.value.trim();
    const itemId = String(modal?.dataset.embyItemId || '').trim();
    const button = document.querySelector('#edit-emby-link-field .edit-emby-link-action');
    if (!title || !button) return;

    if (itemId) {
        await playMovieEmbyFromSearch({ title, emby_item_id: itemId });
        return;
    }

    button.disabled = true;
    button.classList.add('is-loading');
    setEditMovieEmbyFeedback('正在查找 Emby 电影…', 'pending');
    try {
        const result = await callApi(event_map.resolve_movie_emby_playback, { title });
        if (!result.success) throw new Error(result.message || '无法查找 Emby 电影');

        const data = result.data || {};
        if (data.status === 'linked' && data.playback?.id) {
            rememberMovieEmbyLink(title, data.playback.id);
            setEditMovieEmbyFeedback('绑定成功', 'success');
            return;
        }
        if (data.status === 'candidates') {
            setEditMovieEmbyFeedback('请选择对应的 Emby 电影', 'pending');
            openEmbyLinkSelection(title, 0, data.candidates || [], {
                playbackTarget: 'modal',
                linkMode: 'save-only'
            });
            return;
        }
        throw new Error('未找到可绑定的 Emby 电影');
    } catch (error) {
        setEditMovieEmbyFeedback('绑定失败', 'error');
        showAlert({
            title: 'Emby',
            message: error.message || '无法绑定 Emby 电影',
            type: 'warning',
            showCancel: false
        });
    } finally {
        button.disabled = false;
        button.classList.remove('is-loading');
    }
}

async function playMovieEmbyFromSearch(movie) {
    if (!movie?.title || !movie.emby_item_id) return;
    try {
        const result = await callApi(event_map.resolve_movie_emby_playback, { title: movie.title });
        if (!result.success) throw new Error(result.message || '无法获取 Emby 播放信息。');
        const data = result.data || {};
        if (data.status === 'linked' && data.playback?.streamUrl) {
            rememberMovieEmbyLink(movie.title, data.playback.id);
            openEmbyPlayer(data.playback.streamUrl, data.playback.name || movie.title, 0, {
                movieTitle: movie.title,
                itemId: data.playback.id
            });
            return;
        }
        if (data.status === 'candidates') {
            rememberMovieEmbyLink(movie.title, null);
            openEmbyLinkSelection(movie.title, 0, data.candidates || [], { playbackTarget: 'modal' });
            return;
        }
        throw new Error('未找到匹配的 Emby 电影。');
    } catch (error) {
        showAlert({
            title: 'Emby',
            message: error.message || '无法启动 Emby 播放。',
            type: 'warning',
            showCancel: false
        });
    }
}

function searchEmby() {
    const query = document.getElementById('emby-search-input').value;
    const resultsDiv = document.getElementById('emby-results');
    const requestId = ++embySearchRequestId;
    
    if (!query.trim()) {
        resetEmbyModalHeight();
        setNotification(resultsDiv, 'warning', '请输入搜索内容');
        return;
    }
    
    setNotification(resultsDiv, 'info', '正在搜索...');
    
    callApi(event_map.search_emby, { query })
        .then(result => {
            if (requestId !== embySearchRequestId) return;

            if (!result.success) {
                throw new Error(result.message || 'Emby 搜索失败。');
            }

            const items = result.data?.items || [];
            if (items.length === 0) {
                resetEmbyModalHeight();
                setNotification(resultsDiv, 'info', '未找到相关影片');
                return;
            }
            
            const fragment = document.createDocumentFragment();
            const resultUnit = embyLinkSelectionContext ? '个候选' : '个结果';
            fragment.appendChild(createResultsCountSummary(items.length, resultUnit, 'emby-results-count'));
            const container = createEl('div', { className: 'columns is-multiline' });
            
            items.forEach(movie => {
                const movieName = movie.name || '';
                const imageUrl = movie.imageUrl || '';
                const streamUrl = movie.streamUrl || '';
                const column = createEl('div', { className: 'column emby-result-column' });
                const card = createEl('div', {
                    className: streamUrl ? 'card movie-card emby-playable-card' : 'card movie-card emby-unplayable-card',
                    attrs: streamUrl
                        ? { role: 'button', tabindex: '0', 'aria-label': `播放 ${movieName}` }
                        : { 'aria-disabled': 'true' }
                }, [
                    createEl('div', { className: 'card-image' }, [
                        createEl('figure', { className: 'image is-2by3' }, [
                            createEl('img', {
                                attrs: {
                                    alt: movieName,
                                    src: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
                                },
                                dataset: { src: imageUrl }
                            }),
                            createEl('div', { className: 'runtime-badge', text: formatRuntime(movie.runtimeTicks) })
                        ])
                    ]),
                    createEl('div', { className: 'card-content fixed-height emby-card-content' }, [
                        createEl('p', {
                            className: 'title is-6 movie-title',
                            text: movieName,
                            dataset: { fullTitle: movieName }
                        })
                    ])
                ]);
                column.appendChild(card);
                
                // 为新加载的图片添加懒加载观察
                const img = column.querySelector('img');
                prepareDeferredImage(img, imageUrl);
                const movieCard = column.querySelector('.movie-card');
                if (movieCard && streamUrl) {
                    const playMovie = () => {
                        if (embyLinkSelectionContext) {
                            linkMovieEmby(movie);
                            return;
                        }
                        openEmbyPlayer(streamUrl, movieName);
                    };
                    movieCard.addEventListener('click', playMovie);
                    movieCard.addEventListener('keydown', event => {
                        if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            playMovie();
                        }
                    });
                }
                
                container.appendChild(column);
            });
            
            fragment.appendChild(container);
            clearElement(resultsDiv);
            resultsDiv.appendChild(fragment);
            resizeEmbyModalForResults();
        })
        .catch(error => {
            if (requestId !== embySearchRequestId) return;

            resetEmbyModalHeight();
            setNotification(resultsDiv, 'danger', '搜索出错，请稍后重试');
            showAlert({
                title: '搜索出错',
                message: error.message || '搜索过程出错',
                type: 'error',
                showCancel: false
            });
        });
}

function formatRuntime(ticks) {
    if (!ticks) return '';
    const minutes = Math.floor(ticks / (10000000 * 60));
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return hours > 0 ? 
        `${hours}时${remainingMinutes}分` : 
        `${remainingMinutes}分钟`;
}
let serviceConfig = null;
let serviceConfigSequence = 0;

function syncServiceModal(modal, reload = false) {
    const key = modal.dataset.service;
    const link = modal.querySelector('.service-external');
    const route = serviceConfig?.service_routes?.[key];
    const enabled = Boolean(route && serviceConfig.services?.[key]);
    const url = key === 'jackett' ? route + '?path=' + encodeURIComponent('/UI/Dashboard#search') : route;
    link.hidden = !enabled;
    if (enabled) link.setAttribute('href', url);
    else link.removeAttribute('href');

    // Emby has its own search interface. Only the embedded services need a frame.
    const frame = modal.querySelector('iframe');
    if (!frame) return;
    const notice = modal.querySelector('.service-notice');
    frame.hidden = !enabled;
    notice.hidden = enabled;
    if (!enabled) {
        frame.removeAttribute('src');
        notice.textContent = !serviceConfig ? '正在读取服务配置…'
            : !route ? '服务配置读取失败，请重新打开窗口。'
            : '请先在设置 → 服务连接中配置并启用' + frame.title + '。';
        return;
    }
    if (reload || frame.getAttribute('src') !== url) frame.src = url;
}

// Keep the new-tab link and iframe on the same local route, including after settings changes.
async function refreshServiceConfig(changedService) {
    const sequence = ++serviceConfigSequence;
    const result = await callApi(event_map.get_services_config);
    if (sequence !== serviceConfigSequence) return;
    serviceConfig = result.success ? result.data : {};
    for (const modal of document.querySelectorAll('.modal[data-service]')) {
        if (ModalManager.activeModals.has(modal.id) || modal.hasAttribute('data-opening')) {
            syncServiceModal(modal, changedService === modal.dataset.service);
        }
    }
    if (!result.success && changedService) throw new Error('设置已保存，服务配置读取失败，请刷新页面。');
}

refreshServiceConfig();

function openServiceModal(modalId) {
    const modal = document.getElementById(modalId);
    const restoring = ModalManager.minimizedModals.has(modalId);
    if (serviceConfig && !serviceConfig.services) {
        serviceConfig = null;
        refreshServiceConfig();
    }
    syncServiceModal(modal, !restoring);
    if (restoring) return ModalManager.restoreModal(modalId);
    modal.setAttribute('data-opening', '');
    ModalManager.open(modalId);
    requestAnimationFrame(() => modal.removeAttribute('data-opening'));
}

function closeJackettModal() {
    ModalManager.close('jackettModal');
}

function closeThunderModal() {
    ModalManager.close('thunderModal');
}

// What's the link?查询相关代码
function openWtlModal() {
    initializeWtlSearchCache();
    renderWtlRecentSearches();
    if (ModalManager.minimizedModals.has('wtlModal')) {
        ModalManager.restoreModal('wtlModal');
        if (typeof checkWtlStatus === 'function') checkWtlStatus();
    } else {
        ModalManager.open('wtlModal');
        document.getElementById('wtl-input').value = '';
        clearElement(document.getElementById('wtl-results'));
        if (typeof resetWtlSelection === 'function') resetWtlSelection();
        resetWtlModalHeight();
        if (typeof checkWtlStatus === 'function') checkWtlStatus();
    }
}

function closeWtlModal() {
    ModalManager.close('wtlModal');
}
const WTL_MODAL_DEFAULT_HEIGHT_RATIO = 0.3;
const WTL_MODAL_MAX_HEIGHT_RATIO = 0.9;
const WTL_SEARCH_CACHE_STORAGE_KEY = 'vc-wtl-search-cache-v1';
const WTL_SEARCH_CACHE_LIMIT = 5;
const wtlState = {
    screenshots: [],
    selectedScreenshotUrls: new Set(),
    isImporting: false,
    serviceStatus: 'idle',
    serviceMessage: '',
    serviceLatencyMs: null,
    serviceCached: false,
    serviceCheckedAt: null,
    searchCache: [],
    searchCacheLoaded: false
};

function resetWtlSelection() {
    wtlState.screenshots = [];
    wtlState.selectedScreenshotUrls.clear();
    wtlState.isImporting = false;
}

function centerWtlModal() {
    const modal = document.getElementById('wtlModal');
    const modalCard = modal?.querySelector('.modal-card');
    if (!modalCard || !modal.classList.contains('is-active')) return;

    const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const modalWidth = modalCard.offsetWidth;
    const modalHeight = modalCard.offsetHeight;

    modalCard.style.left = `${Math.max(0, (viewportWidth - modalWidth) / 2)}px`;
    modalCard.style.top = `${Math.max(0, (viewportHeight - modalHeight) / 2)}px`;
}

function resetWtlModalHeight() {
    const modal = document.getElementById('wtlModal');
    const modalCard = modal?.querySelector('.modal-card');
    const modalBody = modal?.querySelector('.modal-card-body');
    if (!modalCard) return;

    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    modalCard.style.height = `${Math.round(viewportHeight * WTL_MODAL_DEFAULT_HEIGHT_RATIO)}px`;
    modalCard.style.maxHeight = `${Math.round(viewportHeight * WTL_MODAL_MAX_HEIGHT_RATIO)}px`;
    modalCard.style.overflow = 'hidden';
    modalCard.style.overflowY = 'hidden';
    if (modalBody) {
        modalBody.scrollTop = 0;
    }
    centerWtlModal();
}

function resizeWtlModalForResults() {
    const modal = document.getElementById('wtlModal');
    const modalCard = modal?.querySelector('.modal-card');
    const modalHead = modal?.querySelector('.modal-card-head');
    const modalBody = modal?.querySelector('.modal-card-body');
    if (!modalCard || !modalHead || !modalBody) return;

    requestAnimationFrame(() => {
        const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
        const minHeight = Math.round(viewportHeight * WTL_MODAL_DEFAULT_HEIGHT_RATIO);
        const maxHeight = Math.round(viewportHeight * WTL_MODAL_MAX_HEIGHT_RATIO);
        const contentHeight = modalHead.offsetHeight + modalBody.scrollHeight;
        const targetHeight = Math.min(Math.max(contentHeight, minHeight), maxHeight);

        modalCard.style.height = `${targetHeight}px`;
        modalCard.style.maxHeight = `${maxHeight}px`;
        modalCard.style.overflow = 'hidden';
        modalCard.style.overflowY = 'hidden';
        centerWtlModal();
    });
}

function getWtlSearchButton() {
    return document.querySelector('#wtlModal [data-action="search-wtl"]');
}

function setWtlSearchDisabled(disabled) {
    const searchButton = getWtlSearchButton();
    if (!searchButton) return;
    searchButton.disabled = disabled;
    searchButton.setAttribute('aria-disabled', disabled ? 'true' : 'false');
}

function formatWtlStatusMeta() {
    if (Number.isFinite(wtlState.serviceLatencyMs)) {
        return `${wtlState.serviceLatencyMs} ms`;
    }
    return '';
}

function updateWtlStatusPanel() {
    const panel = document.getElementById('wtl-status-panel');
    if (!panel) return;

    const text = document.getElementById('wtl-status-text');
    const meta = document.getElementById('wtl-status-meta');
    panel.dataset.state = wtlState.serviceStatus;
    if (text) text.textContent = normalizeUiMessage(wtlState.serviceMessage, '状态未检测');
    if (meta) meta.textContent = formatWtlStatusMeta();
    panel.disabled = wtlState.serviceStatus === 'checking';
    panel.setAttribute('aria-disabled', wtlState.serviceStatus === 'checking' ? 'true' : 'false');
}

function setWtlStatus(status, options = {}) {
    wtlState.serviceStatus = status;
    wtlState.serviceMessage = normalizeUiMessage(options.message, '');
    wtlState.serviceLatencyMs = Number.isFinite(options.latencyMs) ? options.latencyMs : null;
    wtlState.serviceCached = Boolean(options.cached);
    wtlState.serviceCheckedAt = options.checkedAt || null;
    updateWtlStatusPanel();
    setWtlSearchDisabled(status === 'checking');
}

async function checkWtlStatus(options = {}) {
    setWtlStatus('checking', { message: '检测中' });
    try {
        const result = await callApi(event_map.check_wtl_status, { force: Boolean(options.force) }, 'GET');
        const status = result.online ? 'online' : 'offline';
        setWtlStatus(status, {
            message: result.online ? '服务在线' : (result.message || '服务不可达'),
            latencyMs: Number(result.latency_ms),
            cached: Boolean(result.cached),
            checkedAt: result.checked_at
        });
        return result;
    } catch (error) {
        setWtlStatus('offline', { message: error.message || '检测失败' });
        return { success: false, online: false, message: error.message };
    }
}

function refreshWtlStatus() {
    return checkWtlStatus({ force: true });
}

function markWtlApiFailure(statusCode, message) {
    const isLimited = statusCode === 403 || statusCode === 429 || (statusCode >= 500 && statusCode < 600) || !statusCode;
    setWtlStatus(isLimited ? 'limited' : 'online', {
        message: isLimited ? 'API 受限或查询失败' : (message || '查询失败')
    });
}

function getWtlSearchCacheKey(query) {
    const normalizedQuery = String(query || '').trim();
    if (!normalizedQuery) return '';

    try {
        const url = new URL(normalizedQuery);
        if (url.protocol.toLowerCase() === 'magnet:') {
            const exactTopic = url.searchParams.getAll('xt')
                .find(value => /^urn:btih:[a-z0-9]+$/i.test(value));
            if (exactTopic) {
                return `btih:${exactTopic.slice('urn:btih:'.length).toLowerCase()}`;
            }
        }
    } catch (error) {
        // Non-URL values keep exact trimmed matching for compatibility.
    }

    return `query:${normalizedQuery}`;
}

function sanitizeWtlSearchResult(data) {
    const name = String(data?.name || '').trim();
    if (!name) return null;

    const size = Number(data?.size);
    const count = Number(data?.count);
    const screenshots = Array.isArray(data?.screenshots)
        ? data.screenshots
            .map(shot => String(shot?.screenshot || '').trim())
            .filter(Boolean)
            .map(screenshot => ({ screenshot }))
        : [];

    return {
        file_type: String(data?.file_type || ''),
        name,
        size: Number.isFinite(size) ? size : 0,
        count: Number.isFinite(count) ? count : 0,
        screenshots
    };
}

function initializeWtlSearchCache() {
    if (wtlState.searchCacheLoaded) return;
    wtlState.searchCacheLoaded = true;
    wtlState.searchCache = [];

    try {
        const storedValue = window.localStorage.getItem(WTL_SEARCH_CACHE_STORAGE_KEY);
        if (!storedValue) return;
        const parsed = JSON.parse(storedValue);
        if (!Array.isArray(parsed)) throw new Error('Invalid WTL cache');

        const seenKeys = new Set();
        wtlState.searchCache = parsed
            .map(record => {
                const query = String(record?.query || '').trim();
                const cacheKey = getWtlSearchCacheKey(query);
                const data = sanitizeWtlSearchResult(record?.data);
                if (!query || !cacheKey || !data) return null;
                return {
                    query,
                    cacheKey,
                    data,
                    lastUsedAt: Number(record?.lastUsedAt) || 0
                };
            })
            .filter(Boolean)
            .sort((left, right) => right.lastUsedAt - left.lastUsedAt)
            .filter(record => {
                if (seenKeys.has(record.cacheKey)) return false;
                seenKeys.add(record.cacheKey);
                return true;
            })
            .slice(0, WTL_SEARCH_CACHE_LIMIT);
    } catch (error) {
        wtlState.searchCache = [];
        try {
            window.localStorage.removeItem(WTL_SEARCH_CACHE_STORAGE_KEY);
        } catch (storageError) {
            // Keep the empty in-memory cache when storage is unavailable.
        }
    }
}

function persistWtlSearchCache() {
    try {
        window.localStorage.setItem(
            WTL_SEARCH_CACHE_STORAGE_KEY,
            JSON.stringify(wtlState.searchCache)
        );
    } catch (error) {
        // The in-memory cache remains usable for the current page.
    }
}

function findWtlCachedSearch(query, options = {}) {
    initializeWtlSearchCache();
    const cacheKey = getWtlSearchCacheKey(query);
    const index = wtlState.searchCache.findIndex(record => record.cacheKey === cacheKey);
    if (index < 0) return null;

    const record = wtlState.searchCache[index];
    if (options.touch !== false) {
        record.lastUsedAt = Date.now();
        wtlState.searchCache.splice(index, 1);
        wtlState.searchCache.unshift(record);
        persistWtlSearchCache();
        renderWtlRecentSearches();
    }
    return record;
}

function cacheSuccessfulWtlSearch(query, data) {
    initializeWtlSearchCache();
    const normalizedQuery = String(query || '').trim();
    const cacheKey = getWtlSearchCacheKey(normalizedQuery);
    const safeData = sanitizeWtlSearchResult(data);
    if (!normalizedQuery || !cacheKey || !safeData) return null;

    wtlState.searchCache = wtlState.searchCache
        .filter(record => record.cacheKey !== cacheKey);
    const record = {
        query: normalizedQuery,
        cacheKey,
        data: safeData,
        lastUsedAt: Date.now()
    };
    wtlState.searchCache.unshift(record);
    wtlState.searchCache = wtlState.searchCache.slice(0, WTL_SEARCH_CACHE_LIMIT);
    persistWtlSearchCache();
    renderWtlRecentSearches();
    return record;
}

function clearWtlSearchCache() {
    wtlState.searchCacheLoaded = true;
    wtlState.searchCache = [];
    try {
        window.localStorage.removeItem(WTL_SEARCH_CACHE_STORAGE_KEY);
    } catch (error) {
        // Clearing the in-memory records is still sufficient for this page.
    }
    renderWtlRecentSearches();
}

function loadWtlCachedRecord(record) {
    if (!record) return;
    const input = document.getElementById('wtl-input');
    if (input) input.value = record.query;
    const touchedRecord = findWtlCachedSearch(record.query) || record;
    renderWtlSearchResult(touchedRecord.data, {
        cached: true,
        query: touchedRecord.query
    });
}

function refreshWtlCachedRecord(record) {
    loadWtlCachedRecord(record);
    return searchWtl({ force: true, query: record.query });
}

function renderWtlRecentSearches() {
    initializeWtlSearchCache();
    const panel = document.getElementById('wtl-recent-searches');
    const list = document.getElementById('wtl-recent-list');
    if (!panel || !list) return;

    clearElement(list);
    panel.hidden = wtlState.searchCache.length === 0;
    if (panel.hidden) return;

    wtlState.searchCache.forEach(record => {
        const loadButton = createEl('button', {
            className: 'wtl-recent-load',
            attrs: {
                type: 'button',
                title: record.data.name
            }
        }, [
            createEl('span', { className: 'wtl-recent-name', text: record.data.name })
        ]);
        loadButton.addEventListener('click', () => loadWtlCachedRecord(record));

        const refreshButton = createEl('button', {
            className: 'wtl-recent-refresh',
            attrs: {
                type: 'button',
                title: '重新查询',
                'aria-label': `重新查询 ${record.data.name}`
            }
        }, [
            createSpriteSvg('search-btn-icon', {
                width: 13,
                height: 13,
                fill: 'currentColor',
                ariaLabel: '重新查询'
            })
        ]);
        refreshButton.addEventListener('click', () => refreshWtlCachedRecord(record));

        list.appendChild(createEl('div', {
            className: 'wtl-recent-item',
            attrs: { role: 'listitem' }
        }, [loadButton, refreshButton]));
    });
}

function createWtlCacheNotice(query) {
    const refreshButton = createEl('button', {
        className: 'wtl-cache-refresh',
        attrs: { type: 'button' },
        text: '重新查询'
    });
    refreshButton.addEventListener('click', () => searchWtl({ force: true, query }));
    return createEl('div', { className: 'wtl-cache-notice' }, [
        createEl('span', { text: '缓存结果' }),
        refreshButton
    ]);
}

function renderWtlSearchResult(data, options = {}) {
    const resultsDiv = document.getElementById('wtl-results');
    if (!resultsDiv) return;
    resetWtlSelection();
    clearElement(resultsDiv);
    if (options.cached) {
        resultsDiv.appendChild(createWtlCacheNotice(options.query || ''));
    }
    resultsDiv.appendChild(createWtlResultBox(data));
    resultsDiv.querySelectorAll('img').forEach(img => {
        if (!img.complete) {
            img.addEventListener('load', resizeWtlModalForResults, { once: true });
            img.addEventListener('error', resizeWtlModalForResults, { once: true });
        }
    });
    resizeWtlModalForResults();
}

function searchWtl(options = {}) {
    const input = document.getElementById('wtl-input');
    const query = String(options.query ?? input?.value ?? '').trim();
    const resultsDiv = document.getElementById('wtl-results');
    const forceRefresh = options.force === true;
    if (input) input.value = query;

    if (!query) {
        resetWtlModalHeight();
        setNotification(resultsDiv, 'warning', '请输入链接');
        return;
    }

    const cachedRecord = findWtlCachedSearch(query, { touch: !forceRefresh });
    if (cachedRecord && !forceRefresh) {
        renderWtlSearchResult(cachedRecord.data, {
            cached: true,
            query: cachedRecord.query
        });
        return;
    }

    if (wtlState.serviceStatus === 'checking') {
        if (!forceRefresh || !cachedRecord) {
            setNotification(resultsDiv, 'warning', 'WTL 服务仍在检测中，请稍后再试');
        }
        return;
    }
    if (wtlState.serviceStatus === 'offline' || wtlState.serviceStatus === 'limited') {
        if (!forceRefresh || !cachedRecord) {
            setNotification(resultsDiv, 'warning', wtlState.serviceMessage || 'WTL 服务当前不可用，请稍后刷新状态');
        }
        return;
    }

    if (!forceRefresh || !cachedRecord) {
        setNotification(resultsDiv, 'info', '正在查询...');
    }

    return fetch(`https://whatslink.info/api/v1/link?url=${encodeURIComponent(query)}`)
        .then(response => {
            if (!response.ok) {
                markWtlApiFailure(response.status, `WTL API HTTP ${response.status}`);
                throw new Error(`WTL API HTTP ${response.status}`);
            }
            return response.json();
        })
        .then(data => {
            const record = cacheSuccessfulWtlSearch(query, data);
            if (!record) {
                throw new Error('WTL API 返回了无效结果');
            }
            setWtlStatus('online', { message: '服务在线' });
            renderWtlSearchResult(record.data);
        })
        .catch(error => {
            if (!forceRefresh || !cachedRecord) {
                resetWtlModalHeight();
            }
            if (wtlState.serviceStatus !== 'limited') {
                markWtlApiFailure(0, error.message);
            }
            if (!forceRefresh || !cachedRecord) {
                setNotification(resultsDiv, 'danger', '查询失败，请检查链接是否正确');
            }
            showAlert({
                title: '查询失败',
                message: error.message || '查询过程出错',
                type: 'error',
                showCancel: false
            });
        });
}

function formatFileSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function createWtlInfoRow(label, value) {
    return createEl('p', {}, [
        createEl('strong', { text: `${label}:` }),
        ` ${value ?? ''}`
    ]);
}

function createWtlScreenshotsLegacy(screenshots) {
    if (!Array.isArray(screenshots) || screenshots.length === 0) return null;
    const container = createEl('div', { className: 'screenshots' });
    screenshots.forEach(shot => {
        const imageUrl = shot?.screenshot || '';
        if (!imageUrl) return;
        container.appendChild(createEl('div', { className: 'screenshot-item' }, [
            createEl('img', { attrs: { src: imageUrl, alt: '截图' } })
        ]));
    });
    return container;
}

function normalizeWtlScreenshots(screenshots) {
    if (!Array.isArray(screenshots)) return [];
    return screenshots
        .map((shot, index) => ({
            url: String(shot?.screenshot || '').trim(),
            index
        }))
        .filter(shot => shot.url);
}

function isWtlEditUploadAvailable() {
    return document.getElementById('editModal')?.classList.contains('is-active')
        && typeof window['addedit-image-upload-areaFiles'] === 'function';
}

function getSelectedWtlScreenshots() {
    return wtlState.screenshots.filter(shot => wtlState.selectedScreenshotUrls.has(shot.url));
}

function getWtlDragScreenshots(shot) {
    if (wtlState.selectedScreenshotUrls.has(shot.url)) {
        const selected = getSelectedWtlScreenshots();
        return selected.length ? selected : [shot];
    }
    return [shot];
}

function updateWtlScreenshotControls(container = document.getElementById('wtl-results')) {
    const selectedCount = getSelectedWtlScreenshots().length;
    container?.querySelectorAll('.wtl-screenshot-item').forEach(item => {
        const isSelected = wtlState.selectedScreenshotUrls.has(item.dataset.url || '');
        item.classList.toggle('is-selected', isSelected);
        item.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    });

    const count = container?.querySelector('.wtl-selected-count');
    if (count) count.textContent = `已选 ${selectedCount} 张`;

    const selectAllButton = container?.querySelector('[data-wtl-action="select-all"]');
    if (selectAllButton) {
        const allSelected = selectedCount > 0 && selectedCount === wtlState.screenshots.length;
        selectAllButton.textContent = allSelected ? '取消全选' : '全选';
        selectAllButton.disabled = wtlState.isImporting || wtlState.screenshots.length === 0;
    }

    const addButton = container?.querySelector('[data-wtl-action="add"]');
    if (addButton) addButton.disabled = wtlState.isImporting || selectedCount === 0;

    const editButton = container?.querySelector('[data-wtl-action="edit"]');
    if (editButton) {
        editButton.disabled = wtlState.isImporting || selectedCount === 0 || !isWtlEditUploadAvailable();
        editButton.title = isWtlEditUploadAvailable() ? '' : '请先打开编辑电影窗口';
    }
}

function toggleWtlScreenshotSelection(url, container) {
    if (!url || wtlState.isImporting) return;
    if (wtlState.selectedScreenshotUrls.has(url)) {
        wtlState.selectedScreenshotUrls.delete(url);
    } else {
        wtlState.selectedScreenshotUrls.add(url);
    }
    updateWtlScreenshotControls(container);
}

function toggleAllWtlScreenshots(container) {
    if (wtlState.isImporting || !wtlState.screenshots.length) return;
    const allSelected = wtlState.selectedScreenshotUrls.size === wtlState.screenshots.length;
    wtlState.selectedScreenshotUrls.clear();
    if (!allSelected) {
        wtlState.screenshots.forEach(shot => wtlState.selectedScreenshotUrls.add(shot.url));
    }
    updateWtlScreenshotControls(container);
}

function wtlDataUrlToFile(dataUrl, filename) {
    const [header, encoded] = String(dataUrl || '').split(',');
    const match = /^data:([^;]+);base64$/.exec(header || '');
    if (!match || !encoded) {
        throw new Error('导入的图片数据无效。');
    }
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
    }
    return new File([bytes], filename || `wtl-screenshot-${Date.now()}.jpg`, { type: match[1] || 'image/jpeg' });
}

function clearWtlDragCache() {
    window.currentDraggedThumbnailFile = null;
    window.currentDraggedThumbnailFiles = [];
    window.currentDraggedThumbnailFilesPromise = null;
}

async function fetchWtlScreenshotFile(shot) {
    const result = await callApi(event_map.fetch_external_image, { url: shot.url });
    if (!result.success) {
        throw new Error(result.message || 'WTL 截图导入失败');
    }
    return wtlDataUrlToFile(
        result.data_url,
        result.filename || `wtl-screenshot-${shot.index + 1}.jpg`
    );
}

function prepareWtlScreenshotDragFiles(shots) {
    const filesPromise = Promise.all(shots.map(shot => fetchWtlScreenshotFile(shot)))
        .then(files => {
            window.currentDraggedThumbnailFiles = files;
            window.currentDraggedThumbnailFile = files.length === 1 ? files[0] : null;
            return files;
        });

    window.currentDraggedThumbnailFilesPromise = filesPromise;
    filesPromise.catch(() => {
        window.currentDraggedThumbnailFile = null;
        window.currentDraggedThumbnailFiles = [];
    });
    return filesPromise;
}

function setWtlScreenshotDraggingState(urls, isDragging) {
    const urlSet = new Set(urls);
    document.querySelectorAll('#wtlModal .wtl-screenshot-item.dragging').forEach(item => {
        item.classList.remove('dragging');
    });
    if (!isDragging) return;

    document.querySelectorAll('#wtlModal .wtl-screenshot-item').forEach(item => {
        item.classList.toggle('dragging', urlSet.has(item.dataset.url || ''));
    });
}

function startWtlScreenshotDrag(event, shot, item) {
    const screenshots = getWtlDragScreenshots(shot);
    setWtlScreenshotDraggingState(screenshots.map(entry => entry.url), true);
    prepareWtlScreenshotDragFiles(screenshots);
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData('text/plain', screenshots.map(entry => entry.url).join('\n'));
    event.dataTransfer.setData('text/uri-list', screenshots.map(entry => entry.url).join('\n'));
    item.classList.add('dragging');
}

async function addSelectedWtlScreenshotsToUploadArea(areaId, label, container) {
    const selected = getSelectedWtlScreenshots();
    if (!selected.length || wtlState.isImporting) return;

    if (areaId === 'edit-image-upload-area' && !isWtlEditUploadAvailable()) {
        showAlert({
            title: '编辑窗口未打开',
            message: '请先打开要编辑的电影，再把 WTL 截图加入编辑电影图片区。',
            type: 'warning',
            showCancel: false
        });
        updateWtlScreenshotControls(container);
        return;
    }

    const addFiles = window[`add${areaId}Files`];
    if (typeof addFiles !== 'function') {
        showAlert({
            title: '加入失败',
            message: `${label}图片区还没有准备好，请稍后再试。`,
            type: 'error',
            showCancel: false
        });
        return;
    }

    wtlState.isImporting = true;
    updateWtlScreenshotControls(container);
    try {
        const files = [];
        for (const shot of selected) {
            files.push(await fetchWtlScreenshotFile(shot));
        }
        addFiles(files);
        showAlert({
            title: '已加入',
            message: `已将 ${files.length} 张 WTL 截图加入${label}图片区。`,
            type: 'success',
            showCancel: false
        });
    } catch (error) {
        showAlert({
            title: 'WTL 截图导入失败',
            message: error.message || '无法导入所选截图',
            type: 'error',
            showCancel: false
        });
    } finally {
        wtlState.isImporting = false;
        updateWtlScreenshotControls(container);
    }
}

function createWtlScreenshotActions(container) {
    const controls = createEl('div', { className: 'wtl-screenshot-actions' });
    const selectedCount = createEl('span', { className: 'wtl-selected-count', text: '已选 0 张' });
    const selectAll = createActionButton({
        className: 'button is-small is-light wtl-screenshot-action',
        text: '全选',
        action: ''
    });
    selectAll.dataset.wtlAction = 'select-all';
    selectAll.removeAttribute('data-action');
    selectAll.addEventListener('click', () => toggleAllWtlScreenshots(container));

    const addButton = createActionButton({
        className: 'button is-small is-info wtl-screenshot-action',
        text: '加入添加电影',
        action: ''
    });
    addButton.dataset.wtlAction = 'add';
    addButton.removeAttribute('data-action');
    addButton.addEventListener('click', () => addSelectedWtlScreenshotsToUploadArea('image-upload-area', '添加电影', container));

    const editButton = createActionButton({
        className: 'button is-small is-link wtl-screenshot-action',
        text: '加入编辑电影',
        action: ''
    });
    editButton.dataset.wtlAction = 'edit';
    editButton.removeAttribute('data-action');
    editButton.addEventListener('click', () => addSelectedWtlScreenshotsToUploadArea('edit-image-upload-area', '编辑电影', container));

    appendChildren(controls, [selectedCount, selectAll, addButton, editButton]);
    return controls;
}

function createWtlScreenshots(screenshots) {
    wtlState.screenshots = normalizeWtlScreenshots(screenshots);
    wtlState.selectedScreenshotUrls.clear();
    if (wtlState.screenshots.length === 0) return null;

    const wrapper = createEl('div', { className: 'wtl-screenshots-panel' });
    wrapper.appendChild(createEl('div', { className: 'wtl-screenshots-title', text: '截图' }));
    wrapper.appendChild(createWtlScreenshotActions(wrapper));

    const container = createEl('div', { className: 'screenshots wtl-screenshots' });
    wtlState.screenshots.forEach(shot => {
        const item = createEl('button', {
            className: 'screenshot-item wtl-screenshot-item',
            attrs: {
                type: 'button',
                draggable: 'true',
                'aria-pressed': 'false'
            },
            dataset: { url: shot.url }
        }, [
            createEl('img', { attrs: { src: shot.url, alt: '截图' } }),
            createEl('span', { className: 'wtl-screenshot-check', text: '✓' })
        ]);
        item.addEventListener('click', () => toggleWtlScreenshotSelection(shot.url, wrapper));
        item.addEventListener('dragstart', event => startWtlScreenshotDrag(event, shot, item));
        item.addEventListener('dragend', () => {
            setWtlScreenshotDraggingState([], false);
            setTimeout(clearWtlDragCache, 0);
        });
        container.appendChild(item);
    });

    wrapper.appendChild(container);
    updateWtlScreenshotControls(wrapper);
    return wrapper;
}

function createWtlResultBox(data) {
    const box = createEl('div', { className: 'box' });
    box.appendChild(createEl('div', { className: 'content wtl-result-info' }, [
        createWtlInfoRow('文件类型', data.file_type),
        createWtlInfoRow('资源名称', data.name),
        createWtlInfoRow('总文件大小', formatFileSize(data.size)),
        createWtlInfoRow('文件数量', data.count)
    ]));
    const screenshots = createWtlScreenshots(data.screenshots);
    if (screenshots) box.appendChild(screenshots);
    return box;
}

function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = Math.floor(seconds % 60);
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
}
let settingsNeedsMainRefresh = false;

function markSettingsChanged() {
    settingsNeedsMainRefresh = true;
}

function openSettingsModal() {
    ModalManager.open('settingsModal');
    loadSettings();
}

function closeSettingsModal() {
    ModalManager.close('settingsModal');
    if (settingsNeedsMainRefresh) {
        settingsNeedsMainRefresh = false;
        refreshMainSettingsData();
    }
}

function refreshMainSettingsData() {
    Promise.all([
        loadTags(),
        loadRatingsDimensions(),
        loadFilters()
    ]).then(() => {
        if (hasActiveSearchState()) {
            searchCurrentPage();
        }
    });
}

document.addEventListener('DOMContentLoaded', function() {
    // 标签页切换
    const tabs = document.querySelector('.settings-tabs');
    const contents = document.querySelectorAll('.settings-content');
    
    tabs.addEventListener('click', e => {
        const tab = e.target.closest('[data-tab]');
        if (!tab) return;
        
        // 更新标签页状态
        tabs.querySelectorAll('li').forEach(li => li.classList.remove('is-active'));
        tab.classList.add('is-active');
        
        // 显示对应内容
        const targetId = tab.dataset.tab + 'Settings';
        contents.forEach(content => {
            content.style.display = content.id === targetId ? '' : 'none';
        });
        if (tab.dataset.tab === 'maintenance') {
            loadDatabaseBackups();
        }
    });
});

// 加载设置内容
function loadSettings() {
    return Promise.all([
        loadSettingsTags(),
        loadSettingsRatingDimensions(),
        loadDatabaseBackups()
    ]);
}
// 开始编辑
function startEdit(button) {
    const tr = button.closest('tr');  // 现在是找最近的 tr 元素
    const nameDiv = tr.querySelector('.tag-name, .rating-name');
    const editForm = tr.querySelector('.edit-form');
    
    nameDiv.style.display = 'none';
    editForm.style.display = 'flex';
    editForm.querySelector('input').focus();
}

// 取消编辑
function cancelEdit(button) {
    const tr = button.closest('tr');  // 现在是找最近的 tr 元素
    const nameDiv = tr.querySelector('.tag-name, .rating-name');
    const editForm = tr.querySelector('.edit-form');
    
    nameDiv.style.display = 'block';
    editForm.style.display = 'none';
}

// 保存标签编辑
function saveTagEdit(button, oldName) {
    const tr = button.closest('tr');  // 现在是找最近的 tr 元素
    const input = tr.querySelector('input');
    const newName = input.value.trim();
    const nameDiv = tr.querySelector('.tag-name');
    
    if (!newName || newName === oldName) {
        cancelEdit(button);
        return;
    }
    
    callApi(event_map.update_tag, { 
        old_name: oldName, 
        new_name: newName 
    })
    .then(result => {
        if (result.success) {
            markSettingsChanged();
            // 只更新表格中的显示
            nameDiv.textContent = newName;
            // 更新编辑表单中的值
            input.value = newName;
            tr.dataset.name = newName;
            // 隐藏编辑表单
            cancelEdit(button);
        } else {
            showAlert({
                title: '更新失败',
                message: result.message,
                type: 'error',
                showCancel: false
            });
        }
    });
}

// 保存评分维度编辑
function saveRatingEdit(button, oldName) {
    const tr = button.closest('tr');  // 现在是找最近的 tr 元素
    const input = tr.querySelector('input');
    const newName = input.value.trim();
    const nameDiv = tr.querySelector('.rating-name');
    
    if (!newName || newName === oldName) {
        cancelEdit(button);
        return;
    }
    
    callApi(event_map.update_rating_dimension, {
        old_name: oldName,
        new_name: newName
    })
    .then(result => {
        if (result.success) {
            markSettingsChanged();
            // 只更新表格中的显示
            nameDiv.textContent = newName;
            // 更新编辑表单中的值
            input.value = newName;
            tr.dataset.name = newName;
            // 隐藏编辑表单
            cancelEdit(button);
        } else {
            showAlert({
                title: '更新失败',
                message: result.message,
                type: 'error',
                showCancel: false
            });
        }
    });
}

// 添加新标签
function addNewTag() {
    const input = document.getElementById('newTagInput');
    const tagName = input.value.trim();
    
    if (!tagName) {
        showAlert({
            title: '操作失败',
            message: '请输入标签名称',
            type: 'warning',
            showCancel: false
        });
        return;
    }
    
    callApi(event_map.add_tag, { name: tagName })
        .then(result => {
            if (result.success) {
                markSettingsChanged();
                input.value = '';
                loadSettings(); // 重新加载列表
            } else {
                showAlert({
                    title: '添加失败',
                    message: result.message,
                    type: 'error',
                    showCancel: false
                });
            }
        });
}

// 添加新评分维度
function addNewRating() {
    const input = document.getElementById('newRatingInput');
    const ratingName = input.value.trim();
    
    if (!ratingName) {
        showAlert({
            title: '操作失败',
            message: '请输入评分维度名称',
            type: 'warning',
            showCancel: false
        });
        return;
    }
    
    callApi(event_map.add_rating_dimension, { name: ratingName })
        .then(result => {
            if (result.success) {
                markSettingsChanged();
                input.value = '';
                loadSettings(); // 重新加载列表
            } else {
                showAlert({
                    title: '添加失败',
                    message: result.message,
                    type: 'error',
                    showCancel: false
                });
            }
        });
}

// 加载设置界面的标签列表
function createSettingSaveButton(action) {
    return createActionButton({
        className: 'button is-success is-small save-btn-small',
        action,
        children: [
            createEl('span', { className: 'icon' }, [
                createSpriteSvg('save-btn-icon', { width: 10, height: 10, ariaLabel: '保存' })
            ]),
            createEl('span', { text: '保存' })
        ]
    });
}

function createSettingRow({ name, id = null, type }) {
    const isTag = type === 'tag';
    const tr = createEl('tr', { dataset: { name } });
    if (id !== null && id !== undefined) {
        tr.dataset.id = String(id);
    }

    const nameClass = isTag ? 'tag-name' : 'rating-name';
    const saveAction = isTag ? 'save-tag' : 'save-rating';
    const deleteAction = isTag ? 'delete-tag' : 'delete-rating-dimension';

    const input = createEl('input', {
        className: 'input',
        attrs: { type: 'text' },
        props: { value: name }
    });

    const editForm = createEl('div', { className: 'edit-form' }, [
        input,
        createSettingSaveButton(saveAction),
        createActionButton({
            className: 'button is-light is-small',
            text: '取消',
            action: 'cancel-setting-edit'
        })
    ]);

    const contentCell = createEl('td', {}, [
        createEl('div', { className: 'item-content' }, [
            createEl('div', { className: nameClass, text: name }),
            editForm
        ])
    ]);

    const actionsCell = createEl('td', { className: 'settings-actions-column' }, [
        createEl('div', { className: 'settings-actions' }, [
            createActionButton({
                className: 'button is-info is-small edit-btn settings-action-btn',
                text: '编辑',
                action: 'start-setting-edit'
            }),
            createActionButton({
                className: 'button is-danger is-small settings-action-btn settings-delete-btn',
                text: '删除',
                action: deleteAction
            })
        ])
    ]);

    appendChildren(tr, [contentCell, actionsCell]);
    return tr;
}

// 加载设置界面的标签列表
function loadSettingsTags() {
    return callApi(event_map.get_tags)
        .then(result => {
            if (result.success) {
                const tagsList = document.getElementById('tagsList');
                const tags = result.data || [];
                clearElement(tagsList);
                tags.forEach(tag => {
                    tagsList.appendChild(createSettingRow({ name: tag, type: 'tag' }));
                });

                document.querySelector('.tag-counter').textContent = tags.length;
            }
        });
}

// 加载设置界面的评分维度列表
function loadSettingsRatingDimensions() {
    return callApi(event_map.get_ratings_dimensions)
        .then(result => {
            if (result.success) {
                const ratingsList = document.getElementById('ratingsList');
                const dimensions = result.dimensions || [];
                clearElement(ratingsList);
                dimensions.forEach(dimension => {
                    ratingsList.appendChild(createSettingRow({
                        name: dimension.name,
                        id: dimension.id,
                        type: 'rating'
                    }));
                });
                
                document.querySelector('.rating-counter').textContent = dimensions.length;
            }
        });
}


function deleteTag(button) {
    const tr = button.closest('tr');
    const name = tr?.dataset.name || '';
    if (!name) return;

    callApi(event_map.delete_tag, { name, preview: true }, 'DELETE')
        .then(result => {
            if (!result.success) {
                showAlert({
                    title: '删除失败',
                    message: result.message || '标签不存在',
                    type: 'error',
                    showCancel: false
                });
                return;
            }

            const usageCount = result.usage_count || 0;
            showAlert({
                title: '删除标签',
                message: usageCount > 0
                    ? `标签“${name}”正在被 ${usageCount} 部电影使用。确认删除并清除这些关联吗？`
                    : `确认删除标签“${name}”吗？`,
                type: 'warning',
                confirmText: '删除',
                cancelText: '取消',
                onConfirm: () => confirmDeleteTag(name)
            });
        });
}

function confirmDeleteTag(name) {
    callApi(event_map.delete_tag, { name, confirm: true }, 'DELETE')
        .then(result => {
            if (result.success) {
                markSettingsChanged();
                loadSettings();
            } else {
                showAlert({
                    title: '删除失败',
                    message: result.message || '标签删除失败',
                    type: 'error',
                    showCancel: false
                });
            }
        });
}

function deleteRatingDimension(button) {
    const tr = button.closest('tr');
    const dimensionId = tr?.dataset.id || '';
    const name = tr?.dataset.name || '';
    if (!dimensionId) return;

    callApi(event_map.delete_rating_dimension, { id: dimensionId, preview: true }, 'DELETE')
        .then(result => {
            if (!result.success) {
                showAlert({
                    title: '删除失败',
                    message: result.message || '评分维度不存在',
                    type: 'error',
                    showCancel: false
                });
                return;
            }

            const usageCount = result.usage_count || 0;
            showAlert({
                title: '删除评分维度',
                message: usageCount > 0
                    ? `评分维度“${name}”正在被 ${usageCount} 部电影使用。确认删除并清除这些评分吗？`
                    : `确认删除评分维度“${name}”吗？`,
                type: 'warning',
                confirmText: '删除',
                cancelText: '取消',
                onConfirm: () => confirmDeleteRatingDimension(dimensionId)
            });
        });
}

function confirmDeleteRatingDimension(dimensionId) {
    callApi(event_map.delete_rating_dimension, { id: dimensionId, confirm: true }, 'DELETE')
        .then(result => {
            if (result.success) {
                markSettingsChanged();
                loadSettings();
            } else {
                showAlert({
                    title: '删除失败',
                    message: result.message || '评分维度删除失败',
                    type: 'error',
                    showCancel: false
                });
            }
        });
}
function formatBackupSize(sizeBytes) {
    const size = Number(sizeBytes) || 0;
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    if (size < 1024 * 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`;
    return `${(size / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

function setMaintenanceBusy(isBusy) {
    const maintenanceSettings = document.getElementById('maintenanceSettings');
    if (!maintenanceSettings) return;
    maintenanceSettings.querySelectorAll('button').forEach(button => {
        button.disabled = isBusy;
    });
}

function setMaintenanceStatus(status) {
    const statusElement = document.getElementById('maintenanceDbStatus');
    const panel = document.querySelector('.maintenance-panel');
    if (!statusElement) return;
    if (panel) {
        panel.classList.remove('is-ok', 'is-error', 'is-checking');
    }

    if (status === 'checking') {
        if (panel) panel.classList.add('is-checking');
        statusElement.textContent = '正在检查数据库';
        statusElement.className = 'maintenance-db-status is-checking';
        return;
    }

    const isOk = status === 'ok';
    if (panel) panel.classList.add(isOk ? 'is-ok' : 'is-error');
    statusElement.textContent = isOk ? '数据库连接正常' : '数据库连接异常';
    statusElement.className = `maintenance-db-status ${isOk ? 'is-ok' : 'is-error'}`;
}

function renderDatabaseUpgradeDiagnostic(result = {}) {
    const notice = document.getElementById('maintenanceUpgradeNotice');
    const message = document.getElementById('maintenanceUpgradeMessage');
    const command = document.getElementById('maintenanceUpgradeCommand');
    if (!notice || !message || !command) return;

    const upgradeRequired = Boolean(result.database_upgrade_required);
    notice.hidden = !upgradeRequired;
    message.textContent = upgradeRequired
        ? (result.database_upgrade_message || 'MariaDB 系统表需要升级。')
        : '';
    command.textContent = upgradeRequired ? (result.database_upgrade_command || '') : '';
    command.hidden = !upgradeRequired || !result.database_upgrade_command;
}

function renderScheduledBackupStatus(result = {}) {
    const container = document.getElementById('maintenanceScheduleStatus');
    if (!container) return;

    const schedule = result.scheduled_backup || {};
    clearElement(container);
    container.hidden = false;
    container.classList.toggle('is-enabled', Boolean(schedule.enabled));
    container.classList.toggle('is-disabled', !schedule.enabled);

    const title = schedule.enabled ? '定时备份：已启用' : '定时备份：未启用';
    const details = [];
    if (schedule.configured && !schedule.valid_schedule) {
        details.push('时间配置无效，请使用 HH:MM');
    } else {
        details.push(`计划时间：${schedule.schedule_time || '03:30'}`);
    }
    details.push(`保留数量：${schedule.retention_count ?? 7}`);
    if (schedule.next_run_at) {
        details.push(`下次执行：${schedule.next_run_at}`);
    }
    if (schedule.last_run_at || schedule.last_message) {
        const resultText = schedule.last_result ? `（${schedule.last_result}）` : '';
        details.push(`最近结果：${schedule.last_run_at || '暂无'} ${resultText} ${schedule.last_message || ''}`.trim());
    }
    if (!schedule.configured) {
        details.push('设置 DB_BACKUP_SCHEDULE_ENABLED=1 后启用');
    }

    container.appendChild(createEl('div', { className: 'maintenance-schedule-title', text: title }));
    container.appendChild(createEl('div', { className: 'maintenance-schedule-details', text: details.join(' · ') }));
}

function createBackupTableMessage(message) {
    return createEl('tr', { className: 'maintenance-empty-row' }, [
        createEl('td', {
            text: normalizeUiMessage(message, '备份列表读取失败。'),
            attrs: { colspan: '5' }
        })
    ]);
}

function renderDatabaseBackups(result) {
    const list = document.getElementById('dbBackupsList');
    const notice = document.getElementById('maintenanceAuthNotice');
    const createButton = document.getElementById('createDbBackupButton');
    if (!list) return;

    const enabled = Boolean(result.maintenance_enabled);
    if (notice) notice.hidden = enabled;
    if (createButton) createButton.disabled = !enabled;
    setMaintenanceStatus(result.database_status || 'error');
    renderDatabaseUpgradeDiagnostic(result);
    renderScheduledBackupStatus(result);

    clearElement(list);
    if (!enabled) {
        list.appendChild(createBackupTableMessage('配置 APP_ACCESS_TOKEN 后可使用备份和恢复功能'));
        return;
    }

    const backups = Array.isArray(result.backups) ? result.backups : [];
    if (backups.length === 0) {
        list.appendChild(createBackupTableMessage('暂无数据库备份'));
        return;
    }

    backups.forEach(backup => {
        const backupDataset = {
            filename: backup.filename,
            typeLabel: backup.type_label || '未知',
            includesImages: backup.includes_images ? '1' : '0'
        };
        const restoreButton = createActionButton({
            className: 'button is-info is-small settings-action-btn maintenance-backup-restore-btn',
            text: '恢复',
            action: 'restore-db-backup',
            dataset: backupDataset
        });
        const deleteButton = createActionButton({
            className: 'button is-danger is-small settings-action-btn maintenance-backup-delete-btn',
            text: '删除',
            action: 'delete-db-backup',
            dataset: backupDataset
        });

        list.appendChild(createEl('tr', {}, [
            createEl('td', { text: backup.filename }),
            createEl('td', { text: backup.type_label || '未知' }),
            createEl('td', { text: formatBackupSize(backup.size_bytes) }),
            createEl('td', { text: backup.modified_at || '' }),
            createEl('td', { className: 'settings-actions-column' }, [
                createEl('div', { className: 'settings-actions' }, [restoreButton, deleteButton])
            ])
        ]));
    });
}
function loadDatabaseBackups() {
    const list = document.getElementById('dbBackupsList');
    if (!list) return Promise.resolve();

    setMaintenanceStatus('checking');
    clearElement(list);
    list.appendChild(createBackupTableMessage('正在读取备份列表...'));

    return callApi(event_map.list_db_backups, {}, 'GET')
        .then(result => {
            if (result.success) {
                renderDatabaseBackups(result);
            } else {
                setMaintenanceStatus('error');
                renderDatabaseUpgradeDiagnostic(result);
                renderScheduledBackupStatus(result);
                clearElement(list);
                list.appendChild(createBackupTableMessage(result.message || '备份列表读取失败'));
            }
        })
        .catch(error => {
            setMaintenanceStatus('error');
            renderDatabaseUpgradeDiagnostic({});
            renderScheduledBackupStatus({});
            clearElement(list);
            list.appendChild(createBackupTableMessage(normalizeUiMessage(error.message, '备份列表读取失败。')));
        });
}

function formatMaintenanceErrorMessage(result, fallbackMessage) {
    const message = result.message || fallbackMessage;
    if (result.database_upgrade_required && result.database_upgrade_command) {
        return `${message}\n${result.database_upgrade_command}`;
    }
    return message;
}

function createDatabaseBackup() {
    const createButton = document.getElementById('createDbBackupButton');
    if (createButton?.disabled) return;

    showAlert({
        title: '创建完整备份',
        message: '确认现在创建一份完整备份吗？备份会包含数据库和当前缩略图快照。',
        type: 'info',
        confirmText: '创建',
        cancelText: '取消',
        onConfirm: executeCreateDatabaseBackup
    });
}

function executeCreateDatabaseBackup() {
    setMaintenanceBusy(true);
    callApi(event_map.create_db_backup)
        .then(result => {
            if (result.success) {
                showAlert({
                    title: '备份完成',
                    message: result.backup?.filename
                        ? `已创建完整备份：${result.backup.filename}`
                        : '完整备份已创建',
                    type: 'success',
                    showCancel: false
                });
                loadDatabaseBackups();
            } else {
                renderDatabaseUpgradeDiagnostic(result);
                showAlert({
                    title: '备份失败',
                    message: formatMaintenanceErrorMessage(result, '数据库备份失败'),
                    type: 'error',
                    showCancel: false
                });
            }
        })
        .catch(error => {
            showAlert({
                title: '备份失败',
                message: error.message,
                type: 'error',
                showCancel: false
            });
        })
        .finally(() => {
            setMaintenanceBusy(false);
            loadDatabaseBackups();
        });
}

function restoreDatabaseBackup(button) {
    const filename = button?.dataset.filename || '';
    if (!filename || button.disabled) return;
    const includesImages = button.dataset.includesImages === '1';
    const typeLabel = button.dataset.typeLabel || '备份';
    const restoreMessage = includesImages
        ? `确认恢复${typeLabel}“${filename}”吗？当前数据库和缩略图目录都会精确恢复到该备份时的状态，系统会先自动创建一份恢复前完整备份。`
        : `确认恢复${typeLabel}“${filename}”吗？当前数据库会被覆盖，但此备份不包含缩略图，系统会先自动创建一份恢复前完整备份。`;

    showAlert({
        title: includesImages ? '恢复完整备份' : '恢复数据库备份',
        message: restoreMessage,
        type: 'warning',
        confirmText: '恢复',
        cancelText: '取消',
        onConfirm: () => executeDatabaseRestore(filename)
    });
}

function executeDatabaseRestore(filename) {
    setMaintenanceBusy(true);
    callApi(event_map.restore_db_backup, { filename, confirm: true })
        .then(result => {
            if (result.success) {
                const preRestoreFilename = result.pre_restore_backup?.filename;
                const restoredBackup = result.restored_backup || {};
                const restoreScope = restoredBackup.includes_images ? '数据库和缩略图已恢复' : '数据库已恢复，此备份不包含缩略图';
                showAlert({
                    title: '恢复完成',
                    message: preRestoreFilename
                        ? `${restoreScope}。恢复前完整备份已保存为：${preRestoreFilename}`
                        : `${restoreScope}。`,
                    type: 'success',
                    confirmText: '刷新页面',
                    showCancel: false,
                    onConfirm: () => window.location.reload()
                });
            } else {
                renderDatabaseUpgradeDiagnostic(result);
                setMaintenanceBusy(false);
                showAlert({
                    title: '恢复失败',
                    message: formatMaintenanceErrorMessage(result, '数据库恢复失败'),
                    type: 'error',
                    showCancel: false
                });
                loadDatabaseBackups();
            }
        })
        .catch(error => {
            setMaintenanceBusy(false);
            showAlert({
                title: '恢复失败',
                message: error.message,
                type: 'error',
                showCancel: false
            });
            loadDatabaseBackups();
        });
}

function deleteDatabaseBackup(button) {
    const filename = button?.dataset.filename || '';
    if (!filename || button.disabled) return;
    const typeLabel = button.dataset.typeLabel || '备份';

    showAlert({
        title: '删除备份',
        message: `确认永久删除${typeLabel}“${filename}”吗？此操作不能撤销。`,
        type: 'warning',
        confirmText: '删除',
        cancelText: '取消',
        onConfirm: () => executeDeleteDatabaseBackup(filename)
    });
}

function executeDeleteDatabaseBackup(filename) {
    setMaintenanceBusy(true);
    callApi(event_map.delete_db_backup, { filename, confirm: true }, 'DELETE')
        .then(result => {
            if (result.success) {
                showAlert({
                    title: '删除完成',
                    message: result.deleted_filename
                        ? `已删除备份：${result.deleted_filename}`
                        : '备份文件已删除',
                    type: 'success',
                    showCancel: false
                });
                loadDatabaseBackups();
            } else {
                showAlert({
                    title: '删除失败',
                    message: result.message || '备份删除失败',
                    type: 'error',
                    showCancel: false
                });
                loadDatabaseBackups();
            }
        })
        .catch(error => {
            showAlert({
                title: '删除失败',
                message: error.message,
                type: 'error',
                showCancel: false
            });
            loadDatabaseBackups();
        })
        .finally(() => {
            setMaintenanceBusy(false);
        });
}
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
    const states = { collected:'已收藏', unmatched:'未匹配', ambiguous:'待确认' };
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
            if (f.last_error || f.gap) state.append(el('p','vc-alert',f.last_error||'采集窗口无重叠，请核对并补录'));
            list.fill(row,editing?name:f.name,editing?url:f.url,editing?minutes:f.interval_minutes+' 分钟',
                f.last_success?el('div','',stamp(f.last_success),note('新增 '+f.last_count+' 条')):'尚无',
                state,el('div','',actions,info));
            if (editing) name.focus();
        }
        async function refresh(savedId) {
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
                if (!row.classList.contains('is-editing')) show(row,f,false,savedId===f.id?'已保存':'');
            }
            if (feeds.length && !importer.firstChild) importer.append(importForm(feeds));
            else if (feeds.length) {
                const menu = importer.querySelector('select');
                const selected = menu.value;
                menu.replaceChildren(...feeds.map(f=>new Option(f.name,f.id)));
                menu.value = selected;
            }
            message(status,feeds.length?'':'请先新增订阅源，再导入历史。');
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
        const list = grid(['选择','番号','原标题','来源','发布时间','收藏状态','处理状态'],'vc-posts');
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
        function postRow(post) {
            const row = el('tr','');
            const box = createEl('input',{props:{type:'checkbox'},dataset:{id:post.id},
                attrs:{'aria-label':'选择 '+post.title}});
            const link = createEl('a',{text:post.title,attrs:{target:'_blank',rel:'noopener noreferrer'}});
            if (/^https?:\/\//i.test(post.url)) link.href = post.url;
            const match = el('div',post.collection==='collected'?'vc-marked':'',states[post.collection]);
            if (post.matched_titles.length) match.append(note(post.matched_titles.join('、')));
            list.fill(row,box,post.code||'未解析',link,post.source_name,stamp(post.published_at),match,
                el('span',post.processed?'vc-marked':'vc-muted',post.processed?'已处理':'待处理'));
            return row;
        }
        async function load(page=1,refresh=true) {
            const token = ++sequence;
            if (refresh) filters = {query:q.value,source_id:Number(val(source))||undefined,
                collection:val(state),processed:val(processed)};
            message(status,'正在核对收藏…');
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
function loadTags() {
    return callApi(event_map.get_tags)
        .then(result => {
            if (result.success) {
                const addTagsDiv = document.getElementById('add-tags');
                clearElement(addTagsDiv);
                result.data.forEach(tag => {
                    const tagSpan = document.createElement('span');
                    tagSpan.className = 'tag';
                    tagSpan.textContent = tag;
                    tagSpan.onclick = () => toggleTag(tagSpan);
                    addTagsDiv.appendChild(tagSpan);
                });
            }
        });
}

function toggleTag(tagElement) {
    tagElement.classList.toggle('is-selected');
}

function debounce(func, wait) {
    let timeout;
    function debounced(...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(this, args), wait);
    }
    debounced.cancel = () => {
        clearTimeout(timeout);
    };
    return debounced;
}

// 加载标签和评分维度
function loadFilters() {
    const dimensionSelect = document.getElementById('rating-dimension-filter');
    const previousRatingDimension = dimensionSelect ? dimensionSelect.value : '';
    const previousSelectedTags = getSelectedTags();

    // 加载评分维度
    const ratingsRequest = callApi(event_map.get_ratings_dimensions)
        .then(data => {
            if (data.success) {
                clearElement(dimensionSelect);
                dimensionSelect.appendChild(createEl('option', {
                    text: '全部维度',
                    attrs: { value: '' }
                }));
                
                data.dimensions.forEach(dimension => {
                    const option = document.createElement('option');
                    option.value = dimension.id;
                    option.textContent = dimension.name;
                    dimensionSelect.appendChild(option);
                });
                if ([...dimensionSelect.options].some(option => option.value === previousRatingDimension)) {
                    dimensionSelect.value = previousRatingDimension;
                }
            }
        })
        .catch(error => {
            showAlert({
                title: '加载失败',
                message: error.message || String(error),
                type: 'error',
                showCancel: false
            });
        });

    // 加载标签
    const tagsRequest = callApi(event_map.get_tags)
        .then(data => {
            if (data.success) {
                const tagsFilter = document.getElementById('tags-filter');
                clearElement(tagsFilter); // 清空现有标签
                
                data.data.forEach(tagName => {
                    const tagSpan = document.createElement('span');
                    tagSpan.className = 'tag';
                    tagSpan.textContent = tagName;
                    tagSpan.classList.toggle('is-selected', previousSelectedTags.includes(tagName));
                    tagSpan.addEventListener('click', () => toggleFilterTag(tagSpan));
                    tagsFilter.appendChild(tagSpan);
                });
            }
        })
        .catch(error => {
            showAlert({
                title: '加载失败',
                message: error.message || String(error),
                type: 'error',
                showCancel: false
            });
        });

    return Promise.all([ratingsRequest, tagsRequest]);
}

// 切换标签选中状态
function toggleFilterTag(tagElement) {
    tagElement.classList.toggle('is-selected');
    searchFromControls();
}
const SEARCH_URL_KEYS = ['q', 'rating', 'min', 'tags', 'rec', 'page', 'searched'];
let searchRequestSequence = 0;

function normalizeSearchPage(page, fallback = 1) {
    const requestedPage = Number(page);
    return Number.isFinite(requestedPage) && requestedPage > 0
        ? Math.floor(requestedPage)
        : fallback;
}

// 获取已选中的标签
function getSelectedTags() {
    const tagsFilter = document.getElementById('tags-filter');
    if (!tagsFilter) return [];
    return Array.from(tagsFilter.getElementsByClassName('is-selected'))
                .map(tag => tag.textContent);
}

function normalizeRecommendedFilter(value) {
    const normalized = String(value ?? '').trim();
    return normalized === '1' || normalized === '0' ? normalized : '';
}

function getRecommendedFilterValue() {
    const selected = document.querySelector('#recommended-filter .tag.is-selected');
    return normalizeRecommendedFilter(selected?.dataset.recommendedValue);
}

function setRecommendedFilterValue(value) {
    const normalized = normalizeRecommendedFilter(value);
    let foundSelected = false;

    document.querySelectorAll('#recommended-filter .tag').forEach(tag => {
        const isSelected = normalizeRecommendedFilter(tag.dataset.recommendedValue) === normalized;
        tag.classList.toggle('is-selected', isSelected);
        foundSelected = foundSelected || isSelected;
    });

    if (!foundSelected) {
        const defaultTag = document.querySelector('#recommended-filter .tag[data-recommended-value=""]');
        if (defaultTag) defaultTag.classList.add('is-selected');
    }
}

function toggleRecommendedFilter(tagElement) {
    if (!tagElement) return;
    document.querySelectorAll('#recommended-filter .tag').forEach(tag => {
        tag.classList.toggle('is-selected', tag === tagElement);
    });
    searchFromControls();
}

function getSearchControlsState(page = currentPage) {
    return {
        page: normalizeSearchPage(page, 1),
        title: document.getElementById('search-input')?.value.trim() || '',
        ratingDimension: document.getElementById('rating-dimension-filter')?.value || '',
        minRating: document.getElementById('min-rating-filter')?.value || '',
        recommended: getRecommendedFilterValue(),
        selectedTags: getSelectedTags()
    };
}

function applySearchControlsState(state = {}) {
    const searchInput = document.getElementById('search-input');
    const ratingSelect = document.getElementById('rating-dimension-filter');
    const minRatingSelect = document.getElementById('min-rating-filter');

    if (searchInput) {
        searchInput.value = state.title || '';
    }
    if (ratingSelect) {
        const ratingValue = String(state.ratingDimension || '');
        ratingSelect.value = [...ratingSelect.options].some(option => option.value === ratingValue)
            ? ratingValue
            : '';
    }
    if (minRatingSelect) {
        const minValue = String(state.minRating || '');
        minRatingSelect.value = [...minRatingSelect.options].some(option => option.value === minValue)
            ? minValue
            : '';
    }
    setRecommendedFilterValue(state.recommended);

    const selectedTagSet = new Set(state.selectedTags || []);
    document.querySelectorAll('#tags-filter .tag').forEach(tag => {
        tag.classList.toggle('is-selected', selectedTagSet.has(tag.textContent));
    });

    currentPage = normalizeSearchPage(state.page, 1);
}

function readSearchStateFromUrl() {
    const params = new URLSearchParams(window.location.search);
    return {
        page: normalizeSearchPage(params.get('page'), 1),
        title: params.get('q') || '',
        ratingDimension: params.get('rating') || '',
        minRating: params.get('min') || '',
        recommended: normalizeRecommendedFilter(params.get('rec')),
        selectedTags: (params.get('tags') || '')
            .split(',')
            .map(tag => tag.trim())
            .filter(Boolean)
    };
}

function hasSearchStateInUrl() {
    const params = new URLSearchParams(window.location.search);
    return params.get('searched') === '1' || SEARCH_URL_KEYS
        .filter(key => key !== 'searched')
        .some(key => params.has(key));
}

function hasActiveSearchState() {
    return hasSearchStateInUrl() || allMovies.length > 0 || totalPages > 0;
}

function clearSearchView() {
    searchRequestSequence += 1;
    allMovies = [];
    totalPages = 0;
    searchResultTotal = 0;
    clearElement(document.getElementById('search-message'));
    clearElement(document.getElementById('search-results'));
    clearElement(document.getElementById('pagination'));
}

function syncSearchStateToUrl(state = getSearchControlsState()) {
    if (!window.history || !window.history.replaceState) return;

    const url = new URL(window.location.href);
    const selectedTags = Array.isArray(state.selectedTags) ? state.selectedTags : [];
    const page = normalizeSearchPage(state.page, 1);
    SEARCH_URL_KEYS.forEach(key => url.searchParams.delete(key));

    if (state.title) {
        url.searchParams.set('q', state.title);
    }
    if (state.ratingDimension) {
        url.searchParams.set('rating', state.ratingDimension);
    }
    if (state.minRating) {
        url.searchParams.set('min', state.minRating);
    }
    if (selectedTags.length > 0) {
        url.searchParams.set('tags', selectedTags.join(','));
    }
    if (state.recommended === '1' || state.recommended === '0') {
        url.searchParams.set('rec', state.recommended);
    }
    if (page > 1) {
        url.searchParams.set('page', String(page));
    }
    url.searchParams.set('searched', '1');

    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, '', nextUrl);
}
function searchFromControls() {
    searchMovies(1);
}

function searchCurrentPage(options = {}) {
    searchMovies(currentPage, options);
}

function refreshAfterMovieDelete() {
    if (hasActiveSearchState()) {
        searchCurrentPage({ fallbackToPreviousPage: true });
    }
}

// 按要求搜索电影
function searchMovies(page = 1, options = {}) {
    const requestedPage = normalizeSearchPage(page, 1);
    currentPage = requestedPage;

    const state = getSearchControlsState(currentPage);
    const messageDiv = document.getElementById('search-message');
    const resultsDiv = document.getElementById('search-results');
    const paginationDiv = document.getElementById('pagination');
    const requestId = ++searchRequestSequence;

    const searchParams = {
        title: state.title,
        rating_dimension: state.ratingDimension,
        min_rating: state.minRating,
        recommended: state.recommended,
        tags: state.selectedTags.join(','),
        page: state.page,
        per_page: itemsPerPage
    };

    if (options.showLoading !== false) {
        clearElement(messageDiv);
        renderSearchLoadingSkeleton();
    }

    callApi(event_map.search_movies, searchParams, 'GET')
        .then(result => {
            if (requestId !== searchRequestSequence) return;

            if (result.success) {
                const pagination = result.pagination || {};
                allMovies = Array.isArray(result.data) ? result.data : [];
                currentPage = normalizeSearchPage(pagination.page, currentPage);
                totalPages = Number(pagination.total_pages) || 0;
                searchResultTotal = Math.max(0, Number(pagination.total) || 0);

                if (
                    allMovies.length === 0 &&
                    options.fallbackToPreviousPage &&
                    state.page > 1 &&
                    totalPages > 0
                ) {
                    searchMovies(state.page - 1, { fallbackToPreviousPage: false });
                    return;
                }

                if (options.syncUrl !== false) {
                    syncSearchStateToUrl(getSearchControlsState(currentPage));
                }

                if (allMovies.length === 0) {
                    setNotification(messageDiv, 'info', '未找到电影');
                    clearElement(resultsDiv);
                    clearElement(paginationDiv);
                    searchResultTotal = 0;
                    return;
                }

                displayCurrentPage();
                clearElement(messageDiv);
            } else {
                setNotification(messageDiv, 'warning', result.message || '搜索失败');
                clearElement(resultsDiv);
                clearElement(paginationDiv);
                searchResultTotal = 0;
            }
        })
        .catch(error => {
            if (requestId !== searchRequestSequence) return;
            setNotification(messageDiv, 'danger', normalizeUiMessage(error.message, '搜索出错，请稍后重试。'));
            clearElement(resultsDiv);
            clearElement(paginationDiv);
            searchResultTotal = 0;
        });
}
function displayPagination() {
    updatePagination();
}

function generatePaginationItems() {
    return '';
}
function changePage(page) {
    if (page >= 1 && page <= totalPages) {
        searchMovies(page);
    }
}

const debouncedSearchFromInput = debounce(searchFromControls, 350);

function closeModal() {
    endEditMovieDirtyTracking();
    ModalManager.close('editModal');
    updateThumbnailSelectionControls();
}

// 动态加载非关键资源
function loadNonCriticalResources() {
    // 只加载实际存在的资源文件
    const resources = [
        // 示例: 如果有额外的JavaScript文件
        // { type: 'script', src: '../static/extra-features.js' },
        // 示例: 如果有额外的CSS文件
        // { type: 'style', href: '../static/extra-styles.css' }
    ];
    
    // 如果没有需要延迟加载的资源，可以直接返回
    if (resources.length === 0) return;
    
    resources.forEach(resource => {
        if (resource.type === 'script') {
            const script = document.createElement('script');
            script.src = resource.src;
            script.async = true;
            document.body.appendChild(script);
        } else if (resource.type === 'style') {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = resource.href;
            document.head.appendChild(link);
        }
    });
}

// 页面加载完成后执行
document.addEventListener('DOMContentLoaded', () => {
    initStaticEventDelegates();
    initDynamicEventDelegates();
    loadTags();
    loadNonCriticalResources();
    loadRatingsDimensions();
    setupDropdownPositioning();
    initImageUpload();
});
let ratingsDimensions = [];
const DEFAULT_RATING_VALUE = 3;

// 加载评分维度
function loadRatingsDimensions() {
    return callApi(event_map.get_ratings_dimensions)
        .then(result => {
            if (result.success) {
                ratingsDimensions = result.dimensions;
                // 创建评分表单
                createRatingForms();
            }
        });
}

// 创建评分表单 - 专用于添加电影中创建评分框
function createRatingForms() {
    // 添加电影 表单的评分区域
    const addRatingsContainer = document.getElementById('add-ratings-container');
    if (!addRatingsContainer) return;
    addRatingsContainer.classList.add('vc-rating-list');
    clearElement(addRatingsContainer);
    ratingsDimensions.forEach(dimension => {
        // 为添加电影 表单创建评分字段
        const addField = createRatingField(dimension, false);
        addRatingsContainer.appendChild(addField);
    });
    scheduleRatingNameScrollSync(addRatingsContainer);
}


// 创建评分字段
function createRatingNameElement(name, tagName = 'span', extraClassName = '') {
    const safeName = name || '';
    const className = `vc-rating-name${extraClassName ? ` ${extraClassName}` : ''}`;
    return createEl(tagName, {
        className,
        attrs: {
            tabindex: '0',
            title: safeName
        }
    }, [
        createEl('span', { className: 'vc-rating-name-text', text: safeName })
    ]);
}

function syncRatingNameScrollState(root = document) {
    const scope = root && typeof root.querySelectorAll === 'function' ? root : document;
    scope.querySelectorAll('.vc-rating-name').forEach(nameEl => {
        const textEl = nameEl.querySelector('.vc-rating-name-text');
        if (!textEl) return;

        nameEl.removeAttribute('data-overflowing');
        nameEl.style.removeProperty('--vc-rating-name-scroll-distance');
        nameEl.style.removeProperty('--vc-rating-name-scroll-duration');

        const overflowDistance = Math.ceil(textEl.scrollWidth - nameEl.clientWidth);
        if (overflowDistance > 1) {
            nameEl.dataset.overflowing = 'true';
            nameEl.style.setProperty('--vc-rating-name-scroll-distance', `-${overflowDistance}px`);
            nameEl.style.setProperty(
                '--vc-rating-name-scroll-duration',
                `${Math.max(3.2, Math.min(8, overflowDistance / 18)).toFixed(2)}s`
            );
        }
    });
}

function scheduleRatingNameScrollSync(root = document) {
    requestAnimationFrame(() => syncRatingNameScrollState(root));
}

window.addEventListener('resize', () => scheduleRatingNameScrollSync());

function createRatingField(dimension, isEdit) {
    const prefix = isEdit ? 'edit-' : '';
    const dimensionId = String(dimension.id);
    const rating = createEl('div', {
        className: 'rating',
        dataset: { dimensionId }
    });
    for (let value = 5; value >= 1; value--) {
        rating.appendChild(createEl('input', {
            attrs: {
                type: 'radio',
                id: `${prefix}rating-${dimensionId}-${value}`,
                name: `${prefix}rating-${dimensionId}`,
                value: String(value)
            }
        }));
        rating.appendChild(createSpriteSvg('rating-star-icon', {
            width: 16,
            height: 16,
            fill: 'currentColor',
            ariaLabel: value === 5 ? '星级' : '评分'
        }));
    }
    const field = createEl('div', { className: 'field vc-rating-item' }, [
        createRatingNameElement(dimension.name, 'label', 'label'),
        createEl('div', { className: 'control vc-rating-stars' }, [rating])
    ]);
    // 为新创建的评分字段绑定点击事件
    const stars = field.querySelectorAll('.rating svg');
    stars.forEach(star => {
        star.addEventListener('click', function() {
            const input = this.previousElementSibling;
            if (input) {
                input.checked = true;
                input.dispatchEvent(new Event('change', { bubbles: true }));
            }
        });
    });

    return field;
}

// 收集评分数据
function collectRatings(isEdit = false) {
    const prefix = isEdit ? 'edit-' : '';
    const ratings = [];
    
    ratingsDimensions.forEach(dimension => {
        const checkedInput = document.querySelector(`input[name="${prefix}rating-${dimension.id}"]:checked`);
        const value = checkedInput ? checkedInput.value : DEFAULT_RATING_VALUE;
        ratings.push(`${dimension.id}:${value}`);
    });
    
    return ratings.join(',');
}

// 精确计算拖放位置
function getDragAfterElement(container, x, y) {
    const draggableElements = [...container.querySelectorAll('.existing-image-item:not(.dragging), .preview-item:not(.dragging)')];
    
    // 获取容器的位置信息
    const containerRect = container.getBoundingClientRect();
    const containerTop = containerRect.top;
    const containerLeft = containerRect.left;
    
    // 计算相对于容器的坐标
    const relativeX = x - containerLeft;
    const relativeY = y - containerTop;
    
    // 计算网格布局信息
    const itemWidth = draggableElements[0]?.getBoundingClientRect().width || 0;
    const itemHeight = draggableElements[0]?.getBoundingClientRect().height || 0;
    const gap = 10; // 图片之间的间距
    
    // 计算目标位置的行和列
    const targetRow = Math.floor(relativeY / (itemHeight + gap));
    const targetCol = Math.floor(relativeX / (itemWidth + gap));
    
    // 计算目标索引
    const itemsPerRow = Math.floor(containerRect.width / (itemWidth + gap));
    const targetIndex = targetRow * itemsPerRow + targetCol;
    
    // 如果目标索引超出范围，返回null表示放置在末尾
    if (targetIndex >= draggableElements.length) {
        return null;
    }
    
    return draggableElements[targetIndex];
}
function setEditMovieEmbyFeedback(message = '', state = '') {
    const feedback = document.getElementById('edit-emby-link-feedback');
    if (!feedback) return;
    feedback.textContent = normalizeUiMessage(message, '');
    feedback.hidden = !message;
    feedback.dataset.state = state;
}

function syncEditMovieEmbyState(movieTitle, itemId, options = {}) {
    const modal = document.getElementById('editModal');
    const titleInput = document.getElementById('edit-title');
    const panel = document.querySelector('#edit-emby-link-field .edit-emby-link-panel');
    const status = document.getElementById('edit-emby-link-status');
    const button = document.querySelector('#edit-emby-link-field .edit-emby-link-action');
    const buttonText = button?.querySelector('.edit-emby-link-action-text');
    if (!modal || !panel || !status || !button || !buttonText) return;
    if (movieTitle && titleInput?.value && movieTitle !== titleInput.value) return;

    const normalizedItemId = String(itemId || '').trim();
    const isLinked = Boolean(normalizedItemId);
    modal.dataset.embyItemId = normalizedItemId;
    panel.dataset.linked = String(isLinked);
    status.textContent = isLinked ? '已绑定' : '未绑定';
    buttonText.textContent = isLinked ? '播放' : '绑定';
    button.setAttribute('aria-label', isLinked ? '播放 Emby' : '绑定 Emby');
    button.title = isLinked ? '播放 Emby' : '绑定 Emby';
    button.classList.toggle('is-success', isLinked);
    button.classList.toggle('is-info', !isLinked);
    if (!options.preserveFeedback) setEditMovieEmbyFeedback();
}

function openModal(movie) {
    document.querySelector('.modal-card-title').textContent = `编辑电影：${movie.title}`;
    const modal = document.getElementById('editModal');
    const dirtyTrackingSession = beginEditMovieDirtyTracking();
    
    // 清除旧的日期显示
    const oldDateField = document.querySelector('#edit-movie-form div:has(> p.has-text-grey)');
    if (oldDateField) {
        oldDateField.remove();
    }
    
    // 清空旧的图片区域
    window['resetedit-image-upload-area']();

    // 设置基本信息
    document.getElementById('edit-title').value = movie.title;
    
    // 添加新日期显示
    const dateField = document.createElement('div');
    dateField.className = 'field';
    dateField.appendChild(createEl('p', {
        className: 'has-text-grey',
        text: `添加日期: ${formatDate(movie.added_date)}`
    }));
    // 将日期字段插入到表单开头
    const form = document.getElementById('edit-movie-form');
    form.insertBefore(dateField, form.firstChild);
    const embyLinkField = document.getElementById('edit-emby-link-field');
    if (embyLinkField) dateField.before(embyLinkField);
    syncEditMovieEmbyState(movie.title, movie.emby_item_id);
    
    // 设置推荐状态
    const recommendedRadio = document.getElementById('edit-recommended').checked = movie.recommended === 1;
    if (recommendedRadio) {
        recommendedRadio.checked = true;
    }
    
    // 设置评价
    document.getElementById('edit-review').value = movie.review || '';
    
    // 加载标签
    const tagsReady = loadEditTags().then(() => {
        // 设置已选中的标签
        const tagElements = document.querySelectorAll('#edit-tags .tag');
        const movieTags = String(movie.tag_names || '')
            .split(',')
            .map(tag => tag.trim())
            .filter(Boolean);
        tagElements.forEach(tag => {
            tag.classList.toggle('is-selected', movieTags.includes(tag.textContent.trim()));
        });
    });
    
    // 加载评分维度
    const ratingsReady = loadEditRatings().then(() => {
        // 设置评分
        if (movie.ratings) {
            const ratings = movie.ratings.split(',');
            ratings.forEach(ratingPair => {
                const [dimensionId, value] = ratingPair.split(':');
                const ratingInput = document.querySelector(`input[name="edit-rating-${dimensionId}"][value="${value}"]`);
                if (ratingInput) {
                    ratingInput.checked = true;
                }
            });
        }
    });
    
    // 检查并显示已有图片
    const existingImagesContainer = modal.querySelector('.existing-images');
    existingImagesContainer.style.display = movie.image_filename ? 'flex' : 'none'; // 如果没有已存在图片，则隐藏容器
    clearElement(existingImagesContainer); // 清空现有内容

    // 数组存储当前显示的图片文件名
    const currentImages = new Set();

    if (movie.image_filename && movie.image_filename.trim()) {
        const images = movie.image_filename.split(',');
        images.forEach((filename, index) => {
            if (filename.trim()) {
                const trimmedFilename = filename.trim();
                const imageUrl = buildImageUrl(trimmedFilename, 'cover');
                const imageWrapper = document.createElement('div');
                imageWrapper.className = 'existing-image-item';
                imageWrapper.draggable = true; // 添加可拖拽属性
                imageWrapper.dataset.index = index; // 添加索引用于排序
                const previewImage = createEl('img', { attrs: { alt: '预览图' } });
                prepareDeferredImage(previewImage, imageUrl);
                appendChildren(imageWrapper, [
                    previewImage,
                    createEl('button', {
                        className: 'delete-existing-image',
                        attrs: { type: 'button' },
                        dataset: { filename: trimmedFilename }
                    }, [
                        createSpriteSvg('close-icon', { width: 12, height: 12, ariaLabel: '删除' })
                    ])
                ]);

                // 阻止右键菜单弹出
                imageWrapper.addEventListener('contextmenu', e => e.preventDefault());

                // 添加删除按钮点击事件
                const deleteButton = imageWrapper.querySelector('.delete-existing-image');
                deleteButton.addEventListener('click', (e) => {
                    e.preventDefault();
                    imageWrapper.remove();
                    currentImages.delete(trimmedFilename);
                });

                /* PC端的拖拽使用了HTML5的原生拖放API，dragstart只是标记开始拖拽状态，
                真正的排序和索引更新是在container的dragover事件中完成的。
                而移动端没有原生拖放API，所以在touchmove中模拟了拖放行为。*/

                // 图片拖拽事件 - 开始
                imageWrapper.addEventListener('dragstart', (e) => {
                    e.dataTransfer.setData('text/plain', index);
                    e.dataTransfer.effectAllowed = 'move';
                    // 设置拖拽图像
                    e.dataTransfer.setDragImage(imageWrapper, imageWrapper.offsetWidth / 2, imageWrapper.offsetHeight / 2);
                    imageWrapper.classList.add('dragging');
                    existingImagesContainer.classList.add('dragging-over');
                });
                // 移动端图片拖拽事件 - 开始
                imageWrapper.addEventListener('touchstart', () => {
                    imageWrapper.classList.add('dragging');
                    existingImagesContainer.classList.add('dragging-over');
                }, { passive: true });
                // 图片拖拽事件 - 结束
                imageWrapper.addEventListener('dragend', () => {
                    imageWrapper.classList.remove('dragging');
                    existingImagesContainer.classList.remove('dragging-over');
                });
                // 移动端图片拖拽事件 - 结束
                imageWrapper.addEventListener('touchend', () => {
                    imageWrapper.classList.remove('dragging');
                    existingImagesContainer.classList.remove('dragging-over');
                }, { passive: true });

                existingImagesContainer.appendChild(imageWrapper);
                currentImages.add(trimmedFilename);
            }
        });

        // 容器图片拖拽事件 - 开始
        existingImagesContainer.addEventListener('dragstart', (e) => {
            const imageWrapper = e.target.closest('.existing-image-item');
            if (imageWrapper) {
                imageWrapper.classList.add('dragging');
                existingImagesContainer.classList.add('dragging-over');
                e.dataTransfer.setData('text/plain', imageWrapper.dataset.index);
            }
        });
        // 移动端容器图片拖拽事件 - 开始
        existingImagesContainer.addEventListener('touchstart', (e) => {
            const imageWrapper = e.target.closest('.existing-image-item');
            if (imageWrapper) {
                imageWrapper.classList.add('dragging');
                existingImagesContainer.classList.add('dragging-over');
            }
        }, { passive: true });
        // 容器图片拖拽事件 - 结束
        existingImagesContainer.addEventListener('dragend', updateImageOrder);
        // 移动端容器图片拖拽事件 - 结束
        existingImagesContainer.addEventListener('touchend', updateImageOrder, { passive: true });

        function updateImageOrder(e) {
            const imageWrapper = e.target.closest('.existing-image-item');
            if (imageWrapper) {
                imageWrapper.classList.remove('dragging');
                existingImagesContainer.classList.remove('dragging-over');

                // 更新索引
                const items = existingImagesContainer.querySelectorAll('.existing-image-item');
                items.forEach((item, idx) => {
                    item.dataset.index = idx;
                });
            }
        }

        existingImagesContainer.addEventListener('dragenter', (e) => {
            e.preventDefault();
            existingImagesContainer.classList.add('dragging-over');
        });
        
        existingImagesContainer.addEventListener('dragleave', (e) => {
            e.preventDefault();
            existingImagesContainer.classList.remove('dragging-over');
        });
        
        existingImagesContainer.addEventListener('drop', (e) => {
            e.preventDefault();
            existingImagesContainer.classList.remove('dragging-over');
        });

        // 容器图片拖拽事件 - 移动
        existingImagesContainer.addEventListener('dragover', handleMove);
        // 移动端容器图片拖拽事件 - 移动
        existingImagesContainer.addEventListener('touchmove', handleMove);

        function handleMove(e) {
            e.preventDefault();
            if (e.dataTransfer) {
                e.dataTransfer.dropEffect = 'move';
            }
            existingImagesContainer.classList.add('dragging-over');
        
            const draggingItem = existingImagesContainer.querySelector('.dragging');
            if (!draggingItem) return;
        
            const clientX = e.clientX || e.touches?.[0].clientX;
            const clientY = e.clientY || e.touches?.[0].clientY;
        
            const afterElement = getDragAfterElement(existingImagesContainer, clientX, clientY);
            if (afterElement) {
                existingImagesContainer.insertBefore(draggingItem, afterElement);
            } else {
                existingImagesContainer.appendChild(draggingItem);
            }
        }
    }

    // 将当前图片集合保存到modal元素中，供updateMovie使用
    modal.dataset.currentImages = JSON.stringify(Array.from(currentImages));

    // 显示模态框
    ModalManager.open('editModal');
    updateThumbnailSelectionControls();
    Promise.allSettled([tagsReady, ratingsReady]).then(() => {
        completeEditMovieDirtyTracking(dirtyTrackingSession, movie);
    });
}
async function loadEditTags() {
    try {
        const result = await callApi(event_map.get_tags);
        if (result.success) {
            const editTagsDiv = document.getElementById('edit-tags');
            clearElement(editTagsDiv);
            result.data.forEach(tag => {
                const tagSpan = document.createElement('span');
                tagSpan.className = 'tag';
                tagSpan.textContent = tag;
                tagSpan.onclick = () => toggleTag(tagSpan);
                editTagsDiv.appendChild(tagSpan);
            });
        }
    } catch (error) {
        showAlert({
            title: '加载失败',
            message: error.message || String(error),
            type: 'error',
            showCancel: false
        });
    }
}

// 加载编辑评分 - 专用于编辑窗口中创建评分框
async function loadEditRatings() {
    try {
        const result = await callApi(event_map.get_ratings_dimensions);
        if (result.success) {
            // 创建外层field容器
            const fieldDiv = document.createElement('div');
            fieldDiv.className = 'field';

            // 创建评分框容器
            const ratingsBox = document.createElement('div');
            ratingsBox.className = 'ratings-box';
            
            // 添加标题
            const boxTitle = document.createElement('div');
            boxTitle.className = 'ratings-box-title';
            boxTitle.textContent = '评分';
            
            // 创建评分容器
            const ratingsContainer = document.createElement('div');
            ratingsContainer.id = 'edit-ratings-container';
            ratingsContainer.className = 'vc-rating-list';
            
            // 添加评分维度
            result.dimensions.forEach(dimension => {
                const field = createRatingField(dimension, true);
                ratingsContainer.appendChild(field);
            });
            
            ratingsBox.appendChild(boxTitle);
            ratingsBox.appendChild(ratingsContainer);
            fieldDiv.appendChild(ratingsBox);
            
            // 插入到表单中
            const form = document.querySelector('#edit-movie-form');
            const imageBox = form.querySelector('.image-box').closest('.field');

            // 移除所有已存在的评分框
            const oldRatingsBoxes = form.querySelectorAll('.ratings-box');
            oldRatingsBoxes.forEach(box => {
                const fieldParent = box.closest('.field');
                if (fieldParent) fieldParent.remove();
            });

            // 插入到图片框之前
            form.insertBefore(fieldDiv, imageBox);
            scheduleRatingNameScrollSync(ratingsContainer);
        }
    } catch (error) {
        showAlert({
            title: '加载失败',
            message: error.message || String(error),
            type: 'error',
            showCancel: false
        });
    }
}
function deleteMovie() {
    showAlert({
        title: '确认删除',
        message: '确定要删除这部电影吗？此操作无法撤销。数据库中的图像文件也会被删除。',
        type: 'warning',
        confirmText: '删除',
        cancelText: '取消',
        onConfirm: () => {
            // 保存当前的搜索状态
            saveSearchState();
            
            const title = document.getElementById('edit-title').value;
            callApi(event_map.delete_movie, { title }, 'DELETE')
                .then(result => {
                    if (result.success){
                        closeModal();
                        // 恢复搜索状态并重新搜索
                        restoreSearchState();
                        refreshAfterMovieDelete();
                        showAlert({
                            title: '删除成功',
                            message: result.message || '电影已删除',
                            type: 'success',
                            showCancel: false
                        });
                    } else {
                        showAlert({
                            title: '删除失败',
                            message: result.message || '删除失败',
                            type: 'error',
                            showCancel: false
                        });
                    }
                });
        }
    });
}

// 搜索状态的全局函数
let searchState = {
    page: 1,
    title: '',
    ratingDimension: '',
    minRating: '',
    selectedTags: []
};

// 保存搜索状态的函数
function saveSearchState() {
    searchState = getSearchControlsState(currentPage);
}

// 恢复搜索状态的函数
function restoreSearchState() {
    applySearchControlsState(searchState);
}
async function updateMovie() {
    if (!isEditMovieDirty()) return;
    setEditMovieSavePending(true);
    try {
        const form = document.getElementById('edit-movie-form');
        const title = document.getElementById('edit-title').value;
        const modal = document.getElementById('editModal');
        
        // 保存当前的搜索状态
        saveSearchState();

        // 获取当前保留的现有图片
        const currentImages = getEditExistingImageFilenames();

        // 处理新上传的图片
        const uploadedFiles = window[`getedit-image-upload-areaFiles`]() || [];
        const uploadResults = await Promise.all(uploadedFiles.map(async file => {
            const formData = new FormData();
            formData.append('image', file);
            appendCaptureTimestampToUpload(formData, file);
            const response = await fetch('/api', { 
                method: 'POST', 
                headers: window.getCsrfHeaders ? window.getCsrfHeaders() : {},
                body: formData 
            }).then(res => res.json());
            return response;
        }));

        // 合并现有图片和新上传图片的文件名
        const newFilenames = uploadResults
            .filter(result => result.success)
            .map(result => result.filename);

        const allFilenames = [...currentImages, ...newFilenames].join(',');

        const data = {
            title: title,
            recommended: document.getElementById('edit-recommended').checked ? 1 : 0,
            review: form.querySelector('[id="edit-review"]').value,
            tags: Array.from(document.querySelectorAll('#edit-tags .tag.is-selected')).map(tag => tag.textContent).join(','),
            ratings: collectRatings(true),
            image_filenames: allFilenames,
            // 原始图片列表，用于后端对比删除的图片
            original_images: modal.dataset.currentImages
        };

        const result = await callApi(event_map.update_movie, data, 'PUT');
        if (result.message) {
            endEditMovieDirtyTracking();
            ModalManager.close('editModal');
            updateThumbnailSelectionControls();
            // 恢复搜索状态并重新搜索
            restoreSearchState();
            if (hasActiveSearchState()) {
                searchCurrentPage();
            }
        } else {
            setEditMovieSavePending(false);
            showAlert({
                title: '更新失败',
                message: result.error,
                type: 'error',
                showCancel: false
            });
        }
    } catch (error) {
        setEditMovieSavePending(false);
        showAlert({
            title: '更新失败',
            message: error.message || String(error),
            type: 'error',
            showCancel: false
        });
    }
}
let editMovieDirtySession = 0;
let editMovieBaselineSnapshot = null;
let editMovieDirtyTrackingReady = false;
let editMovieSavePending = false;
let editMovieDirtyCheckFrame = null;
let editMovieDirtyObserver = null;

function getEditMovieSaveButton() {
    return document.querySelector('#editModal [data-action="update-movie"]');
}

function setEditMovieSaveDisabled(disabled) {
    const button = getEditMovieSaveButton();
    if (!button) return;
    button.disabled = disabled;
    button.setAttribute('aria-disabled', String(disabled));
}

function getEditExistingImageFilenames() {
    return Array.from(document.querySelectorAll('#editModal .existing-image-item'))
        .map(item => item.querySelector('.delete-existing-image')?.dataset.filename || '')
        .filter(Boolean);
}

function getEditUploadedFileState() {
    const files = window['getedit-image-upload-areaFiles']?.() || [];
    return files.map(file => ({
        name: file.name || '',
        size: Number(file.size) || 0,
        type: file.type || '',
        lastModified: Number(file.lastModified) || 0,
        captureTimestamp: Number.isFinite(Number(file.captureTimestamp))
            ? Number(file.captureTimestamp)
            : null
    }));
}

function getEditRatingState() {
    return Array.from(document.querySelectorAll('#edit-ratings-container .rating'))
        .map(rating => {
            const dimensionId = String(rating.dataset.dimensionId || '');
            const checked = rating.querySelector('input[type="radio"]:checked');
            return `${dimensionId}:${checked ? checked.value : DEFAULT_RATING_VALUE}`;
        })
        .sort();
}

function getCurrentEditMovieState() {
    return {
        recommended: Boolean(document.getElementById('edit-recommended')?.checked),
        review: document.getElementById('edit-review')?.value || '',
        tags: Array.from(document.querySelectorAll('#edit-tags .tag.is-selected'))
            .map(tag => tag.textContent.trim())
            .sort(),
        ratings: getEditRatingState(),
        existingImages: getEditExistingImageFilenames(),
        uploadedFiles: getEditUploadedFileState()
    };
}

function getInitialEditMovieState(movie) {
    const ratingValues = new Map();
    String(movie.ratings || '').split(',').forEach(pair => {
        const [dimensionId, value] = pair.split(':');
        if (dimensionId && value) ratingValues.set(String(dimensionId), String(value));
    });

    const ratings = Array.from(document.querySelectorAll('#edit-ratings-container .rating'))
        .map(rating => {
            const dimensionId = String(rating.dataset.dimensionId || '');
            return `${dimensionId}:${ratingValues.get(dimensionId) || DEFAULT_RATING_VALUE}`;
        })
        .sort();

    return {
        recommended: movie.recommended === 1 || movie.recommended === true,
        review: movie.review || '',
        tags: String(movie.tag_names || '')
            .split(',')
            .map(tag => tag.trim())
            .filter(Boolean)
            .sort(),
        ratings,
        existingImages: String(movie.image_filename || '')
            .split(',')
            .map(filename => filename.trim())
            .filter(Boolean),
        uploadedFiles: []
    };
}

function serializeEditMovieState(state) {
    return JSON.stringify(state);
}

function isEditMovieDirty() {
    if (!editMovieDirtyTrackingReady || editMovieBaselineSnapshot === null) return false;
    return serializeEditMovieState(getCurrentEditMovieState()) !== editMovieBaselineSnapshot;
}

function updateEditMovieSaveState() {
    editMovieDirtyCheckFrame = null;
    setEditMovieSaveDisabled(editMovieSavePending || !isEditMovieDirty());
}

function scheduleEditMovieDirtyCheck() {
    if (!editMovieDirtyTrackingReady || editMovieDirtyCheckFrame !== null) return;
    editMovieDirtyCheckFrame = requestAnimationFrame(updateEditMovieSaveState);
}

function beginEditMovieDirtyTracking() {
    editMovieDirtySession += 1;
    editMovieBaselineSnapshot = null;
    editMovieDirtyTrackingReady = false;
    editMovieSavePending = false;
    if (editMovieDirtyCheckFrame !== null) {
        cancelAnimationFrame(editMovieDirtyCheckFrame);
        editMovieDirtyCheckFrame = null;
    }
    setEditMovieSaveDisabled(true);
    return editMovieDirtySession;
}

function completeEditMovieDirtyTracking(session, movie) {
    if (session !== editMovieDirtySession) return;
    requestAnimationFrame(() => {
        if (session !== editMovieDirtySession) return;
        editMovieBaselineSnapshot = serializeEditMovieState(getInitialEditMovieState(movie));
        editMovieDirtyTrackingReady = true;
        updateEditMovieSaveState();
    });
}

function endEditMovieDirtyTracking() {
    editMovieDirtySession += 1;
    editMovieBaselineSnapshot = null;
    editMovieDirtyTrackingReady = false;
    editMovieSavePending = false;
    if (editMovieDirtyCheckFrame !== null) {
        cancelAnimationFrame(editMovieDirtyCheckFrame);
        editMovieDirtyCheckFrame = null;
    }
    setEditMovieSaveDisabled(true);
}

function setEditMovieSavePending(pending) {
    editMovieSavePending = Boolean(pending);
    updateEditMovieSaveState();
}

function initEditMovieDirtyTracking() {
    const form = document.getElementById('edit-movie-form');
    if (!form || editMovieDirtyObserver) return;

    form.addEventListener('input', scheduleEditMovieDirtyCheck);
    form.addEventListener('change', scheduleEditMovieDirtyCheck);
    editMovieDirtyObserver = new MutationObserver(scheduleEditMovieDirtyCheck);
    editMovieDirtyObserver.observe(form, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class', 'data-index']
    });
}

document.addEventListener('DOMContentLoaded', initEditMovieDirtyTracking);
function parseMovieRatings(movie) {
    return movie.ratings
        ? movie.ratings.split(',').map(ratingPair => {
            const [dimensionId, value] = ratingPair.split(':');
            return {
                dimensionId: String(dimensionId),
                value: parseInt(value, 10)
            };
        }).filter(rating => rating.value > 0)
        : [];
}

function createRatingItem(rating) {
    const dimension = ratingsDimensions.find(d => d.id.toString() === rating.dimensionId);
    if (!dimension) return null;

    return createEl('div', { className: 'rating-item vc-rating-item' }, [
        createRatingNameElement(dimension.name, 'span', 'dimension-name'),
        createEl('span', { className: 'stars vc-rating-stars' }, [createStarsFragment(rating.value)])
    ]);
}

function appendRatingItems(container, ratings) {
    ratings.forEach(rating => {
        const item = createRatingItem(rating);
        if (item) container.appendChild(item);
    });
}

function createMovieCardTextBlock(value, className, emptyText) {
    const text = value || '';
    return createEl('section', { className: `movie-card-section ${className}${text ? '' : ' is-empty'}` }, [
        createEl('p', {
            className: 'movie-card-section-text',
            text: text || emptyText,
            attrs: text ? { title: text } : {}
        })
    ]);
}

function createMovieCardTags(tagNames) {
    const tags = (tagNames || '')
        .split(',')
        .map(tag => tag.trim())
        .filter(Boolean);
    const content = tags.length
        ? tags.map(tag => createEl('span', { className: 'movie-card-tag', text: tag }))
        : [createEl('span', { className: 'movie-card-empty-text', text: '暂无标签' })];

    return createEl('section', { className: `movie-card-section movie-card-tags${tags.length ? '' : ' is-empty'}` }, [
        createEl('div', { className: 'movie-card-tags-list' }, content)
    ]);
}

function createMovieCardRatings(movie) {
    const ratings = parseMovieRatings(movie);
    const content = createEl('div', {
        className: `movie-card-ratings-list vc-rating-list${ratings.length ? '' : ' is-empty'}`
    });

    if (ratings.length > 0) {
        appendRatingItems(content, ratings);
    } else {
        content.appendChild(createEl('span', { className: 'movie-card-empty-text', text: '暂无评分' }));
    }

    return createEl('section', { className: `movie-card-section movie-card-ratings${ratings.length ? '' : ' is-empty'}` }, [
        content
    ]);
}

function createMovieCardCover(movie, movieIndex) {
    const title = movie.title || '';
    const imageFilename = movie.image_filename || '';
    const firstImageFilename = imageFilename ? imageFilename.split(',')[0].trim() : '';
    const firstImageUrl = firstImageFilename ? buildImageUrl(firstImageFilename, 'cover') : '';

    if (!firstImageUrl) {
        return createEl('div', { className: 'movie-card-cover is-empty' }, [
            createSpriteSvg('thumbnail-icon', { width: 34, height: 34, ariaLabel: '暂无封面' }),
            createEl('span', { text: '暂无封面' })
        ]);
    }

    const cover = createEl('button', {
        className: 'movie-card-cover',
        attrs: { type: 'button', 'aria-label': `预览 ${title}` },
        dataset: {
            action: 'open-image-viewer',
            images: imageFilename,
            title
        }
    });
    const image = createEl('img', { attrs: { alt: title || '电影封面' } });
    prepareDeferredImage(image, firstImageUrl, {
        eager: movieIndex < 3,
        fetchPriority: movieIndex < 3 ? 'high' : 'auto'
    });
    cover.appendChild(image);
    return cover;
}

function createMovieCardEditButton(movieIndex) {
    return createEl('button', {
        className: 'movie-card-edit-btn',
        attrs: { type: 'button', 'aria-label': '编辑电影', title: '编辑电影' },
        dataset: { action: 'edit-movie', movieIndex }
    }, [
        createSpriteSvg('edit-btn-icon', { width: 16, height: 16, ariaLabel: '编辑电影' })
    ]);
}

function createMovieCardEmbyButton(movieIndex) {
    return createEl('button', {
        className: 'movie-card-emby-btn',
        attrs: { type: 'button', 'aria-label': 'Emby 播放', title: 'Emby 播放' },
        dataset: { action: 'play-movie-emby', movieIndex }
    }, [
        createSpriteSvg('emby-icon', { width: 16, height: 16, ariaLabel: 'Emby 播放' })
    ]);
}

function createMovieCardActions(movie, movieIndex) {
    const actions = [];
    if (movie.emby_item_id) {
        actions.push(createMovieCardEmbyButton(movieIndex));
    }
    actions.push(createMovieCardEditButton(movieIndex));
    return createEl('div', { className: 'movie-card-actions' }, actions);
}

function createSkeletonBlock(className) {
    return createEl('span', { className: `skeleton-block ${className}` });
}

function createMovieRecommendBadge() {
    return createEl('div', { className: 'movie-card-recommend-badge', attrs: { 'aria-label': '推荐' } }, [
        createSpriteSvg('recommend-light-icon', { width: 18, height: 18, ariaLabel: '推荐' })
    ]);
}

function createMovieCard(movie, movieIndex) {
    const title = movie.title || '未命名电影';
    const recommended = Boolean(movie.recommended);
    const card = createEl('article', {
        className: `movie-result-card${recommended ? ' is-recommended' : ''}`,
        dataset: { movieIndex }
    });

    if (recommended) {
        card.appendChild(createMovieRecommendBadge());
    }

    appendChildren(card, [
        createMovieCardActions(movie, movieIndex),
        createMovieCardCover(movie, movieIndex),
        createEl('div', { className: 'movie-card-body' }, [
            createEl('h3', { className: 'movie-card-title', text: title, attrs: { title } }),
            createMovieCardTextBlock(movie.review, 'movie-card-review', '暂无评价'),
            createMovieCardTags(movie.tag_names),
            createMovieCardRatings(movie)
        ])
    ]);

    return card;
}

function createSearchSkeletonCard() {
    return createEl('article', { className: 'movie-result-card search-skeleton-card' }, [
        createEl('div', { className: 'movie-card-actions movie-card-actions-placeholder' }, [
            createEl('span', { className: 'skeleton-button movie-card-edit-placeholder' })
        ]),
        createSkeletonBlock('skeleton-cover'),
        createEl('div', { className: 'movie-card-body' }, [
            createSkeletonBlock('skeleton-line skeleton-line-wide'),
            createSkeletonBlock('skeleton-panel'),
            createSkeletonBlock('skeleton-panel skeleton-panel-small'),
            createSkeletonBlock('skeleton-panel skeleton-panel-small')
        ])
    ]);
}

function renderSearchLoadingSkeleton(rowCount = itemsPerPage) {
    const resultsDiv = document.getElementById('search-results');
    const paginationDiv = document.getElementById('pagination');
    if (!resultsDiv) return;

    clearElement(resultsDiv);
    clearElement(paginationDiv);
    searchResultTotal = 0;

    const grid = createEl('div', { className: 'movie-results-grid search-skeleton' });
    for (let index = 0; index < rowCount; index++) {
        grid.appendChild(createSearchSkeletonCard());
    }

    resultsDiv.appendChild(grid);
}

// 搜索结果显示
function displayCurrentPage() {
    const resultsDiv = document.getElementById('search-results');
    clearElement(resultsDiv);

    if (allMovies.length === 0) {
        resultsDiv.appendChild(createNotification('info', '没有找到电影'));
        clearElement(document.getElementById('pagination'));
        return;
    }

    resultsDiv.appendChild(createResultsCountSummary(searchResultTotal, '部电影', 'movie-results-count'));

    const grid = createEl('div', { className: 'movie-results-grid' });
    allMovies.forEach((movie, index) => {
        grid.appendChild(createMovieCard(movie, index));
    });

    resultsDiv.appendChild(grid);
    scheduleRatingNameScrollSync(grid);

    updatePagination();
    setupDropdownPositioning();
}

function setupDropdownPositioning() {
    document.addEventListener('mouseover', function(e) {
        const dropdown = e.target.closest('.dropdown');
        if (!dropdown) return;

        const menu = dropdown.querySelector('.dropdown-menu');
        if (!menu) return;

        const viewportHeight = window.innerHeight;
        const dropdownRect = dropdown.getBoundingClientRect();
        const menuHeight = menu.offsetHeight;
        const spaceBelow = viewportHeight - dropdownRect.bottom;

        menu.style.bottom = 'auto';
        menu.style.top = 'auto';

        if (spaceBelow < menuHeight && dropdownRect.top > menuHeight) {
            menu.style.bottom = '100%';
            menu.style.marginBottom = '5px';
        } else {
            menu.style.top = '100%';
            menu.style.marginTop = '5px';
        }

        menu.style.left = '0';
        menu.style.right = 'auto';

        const menuRect = menu.getBoundingClientRect();
        if (menuRect.right > window.innerWidth) {
            menu.style.left = 'auto';
            menu.style.right = '0';
        }
    });
}
function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    }).replace(/\//g, '-');
}

// 辅助函数：渲染星星
function renderStars(rating) {
    return createStarsFragment(rating);
}
// 辅助函数：获取星星颜色
function getStarColor(rating) {
    const ratingElement = document.querySelector('.rating');
    const styles = getComputedStyle(ratingElement);
    return styles.getPropertyValue(`--star-${rating}`).trim(); // 动态获取变量中保存的颜色
}

// 更新分页控件
function createPaginationAnchor(label, page, options = {}) {
    const {
        className = 'pagination-link',
        current = false,
        disabled = false
    } = options;
    const attrs = {};
    const dataset = { action: 'change-page', page };

    if (current) {
        attrs['aria-current'] = 'page';
    }
    if (disabled) {
        attrs.disabled = true;
        attrs['aria-disabled'] = 'true';
    }

    return createEl('a', {
        className: `${className}${current ? ' is-current' : ''}`,
        text: label,
        attrs,
        dataset
    });
}

function createPaginationEllipsis() {
    return createEl('li', {}, [
        createEl('span', { className: 'pagination-ellipsis' }, ['…'])
    ]);
}

// 更新分页控件
function updatePagination() {
    renderPagination(document.getElementById('pagination'), currentPage, totalPages);
}

function renderPagination(paginationDiv, currentPage, totalPages) {
    if (!paginationDiv) return;
    clearElement(paginationDiv);
    if (totalPages <= 0) return;

    const nav = createEl('nav', {
        className: 'pagination is-centered',
        attrs: { role: 'navigation', 'aria-label': '分页导航' }
    });

    nav.appendChild(createPaginationAnchor('上一页', currentPage - 1, {
        className: 'pagination-previous',
        disabled: currentPage <= 1
    }));
    nav.appendChild(createPaginationAnchor('下一页', currentPage + 1, {
        className: 'pagination-next',
        disabled: currentPage >= totalPages
    }));

    const pageList = createEl('ul', { className: 'pagination-list' });
    const delta = 2;

    if (currentPage > delta + 1) {
        pageList.appendChild(createEl('li', {}, [createPaginationAnchor('1', 1)]));
        if (currentPage > delta + 2) {
            pageList.appendChild(createPaginationEllipsis());
        }
    }

    for (let i = Math.max(1, currentPage - delta); i <= Math.min(totalPages, currentPage + delta); i++) {
        pageList.appendChild(createEl('li', {}, [
            createPaginationAnchor(String(i), i, { current: i === currentPage })
        ]));
    }

    if (currentPage < totalPages - delta) {
        if (currentPage < totalPages - delta - 1) {
            pageList.appendChild(createPaginationEllipsis());
        }
        pageList.appendChild(createEl('li', {}, [createPaginationAnchor(String(totalPages), totalPages)]));
    }

    nav.appendChild(pageList);
    paginationDiv.appendChild(nav);
}
const thumbnailState = {
    source: 'local',
    currentPath: '',
    currentListing: null,
    embyQuery: '',
    embyResults: [],
    selectedVideo: null,
    captures: [],
    selectedCaptureIds: new Set(),
    initialized: false,
    isBatchRunning: false,
    abortBatch: false,
    fpsProbeToken: 0,
    adaptiveFps: 30,
    directoryRequestToken: 0,
    embyRequestToken: 0,
    sessionToken: 0,
    seekToken: 0,
    stepSeekToken: 0,
    stepSeekTimer: null,
    pendingStepTarget: null,
    pendingStepShouldResume: false
};

function openThumbnailModal() {
    if (ModalManager.minimizedModals.has('thumbnailModal')) {
        ModalManager.restoreModal('thumbnailModal');
    } else {
        ModalManager.open('thumbnailModal');
    }
    initThumbnailTool();
    syncThumbnailSourceControls();
    if (thumbnailState.source === 'emby') {
        renderThumbnailEmbyResults(thumbnailState.embyResults);
    } else if (!thumbnailState.currentListing) {
        loadThumbnailDirectory('');
    }
}

function closeThumbnailModal() {
    resetThumbnailToolState();
    ModalManager.close('thumbnailModal');
}

function resetThumbnailToolState() {
    thumbnailState.abortBatch = true;
    thumbnailState.isBatchRunning = false;
    thumbnailState.directoryRequestToken += 1;
    thumbnailState.fpsProbeToken += 1;
    thumbnailState.sessionToken += 1;
    thumbnailState.seekToken += 1;
    thumbnailState.stepSeekToken += 1;
    thumbnailState.embyRequestToken += 1;
    clearTimeout(thumbnailState.stepSeekTimer);
    thumbnailState.stepSeekTimer = null;
    thumbnailState.pendingStepTarget = null;
    thumbnailState.pendingStepShouldResume = false;

    const video = document.getElementById('thumbnail-video');
    if (video) {
        video.pause();
        video.removeAttribute('src');
        video.load();
    }

    thumbnailState.source = 'local';
    thumbnailState.currentPath = '';
    thumbnailState.currentListing = null;
    thumbnailState.embyQuery = '';
    thumbnailState.embyResults = [];
    thumbnailState.selectedVideo = null;
    thumbnailState.adaptiveFps = 30;
    thumbnailState.captures.forEach(capture => URL.revokeObjectURL(capture.url));
    thumbnailState.captures = [];
    thumbnailState.selectedCaptureIds.clear();
    clearThumbnailDragCache();

    const list = document.getElementById('thumbnail-file-list');
    if (list) clearElement(list);

    const breadcrumbs = document.getElementById('thumbnail-breadcrumbs');
    if (breadcrumbs) clearElement(breadcrumbs);

    const embyInput = document.getElementById('thumbnail-emby-search-input');
    if (embyInput) embyInput.value = '';

    setThumbnailStatus('请选择视频文件');
    updateThumbnailProgress(0);
    setThumbnailBatchControls(false);

    const summary = document.getElementById('thumbnail-batch-summary');
    if (summary) summary.textContent = '';

    renderThumbnailCaptures();
    syncThumbnailSourceControls();
    syncThumbnailPercentPreset();
    updateThumbnailBatchSummary();
    updateThumbnailSelectionControls();
}
function initThumbnailTool() {
    if (thumbnailState.initialized) return;

    const modal = document.getElementById('thumbnailModal');
    if (!modal) return;

    const video = document.getElementById('thumbnail-video');
    const localSourceButton = document.getElementById('thumbnail-source-local');
    const embySourceButton = document.getElementById('thumbnail-source-emby');
    const embySearchInput = document.getElementById('thumbnail-emby-search-input');
    const embySearchButton = document.getElementById('thumbnail-emby-search-button');
    const upButton = document.getElementById('thumbnail-up-button');
    const refreshButton = document.getElementById('thumbnail-refresh-button');
    const frameBack = document.getElementById('thumbnail-frame-back');
    const frameForward = document.getElementById('thumbnail-frame-forward');
    const secondBack = document.getElementById('thumbnail-second-back');
    const secondForward = document.getElementById('thumbnail-second-forward');
    const fiveSecondBack = document.getElementById('thumbnail-five-second-back');
    const fiveSecondForward = document.getElementById('thumbnail-five-second-forward');
    const fiveMinuteBack = document.getElementById('thumbnail-five-minute-back');
    const fiveMinuteForward = document.getElementById('thumbnail-five-minute-forward');
    const minuteBack = document.getElementById('thumbnail-minute-back');
    const minuteForward = document.getElementById('thumbnail-minute-forward');
    const captureButton = document.getElementById('thumbnail-capture-current');
    const batchButton = document.getElementById('thumbnail-batch-capture');
    const clearButton = document.getElementById('thumbnail-clear-captures');
    const selectAllButton = document.getElementById('thumbnail-select-all');
    const sendAddButton = document.getElementById('thumbnail-send-add');
    const sendEditButton = document.getElementById('thumbnail-send-edit');
    const downloadSelectedButton = document.getElementById('thumbnail-download-selected');
    const percentInput = document.getElementById('thumbnail-percent-step');
    const presetButtons = modal.querySelectorAll('.thumbnail-percent-preset');

    localSourceButton?.addEventListener('click', () => setThumbnailSource('local'));
    embySourceButton?.addEventListener('click', () => setThumbnailSource('emby'));
    embySearchButton?.addEventListener('click', searchThumbnailEmby);
    embySearchInput?.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
            event.preventDefault();
            searchThumbnailEmby();
        }
    });

    upButton?.addEventListener('click', () => {
        if (thumbnailState.currentPath) {
            loadThumbnailDirectory(getThumbnailParentPath(thumbnailState.currentPath));
        }
    });
    refreshButton?.addEventListener('click', () => loadThumbnailDirectory(thumbnailState.currentPath));
    frameBack?.addEventListener('click', () => stepThumbnailVideo(-getThumbnailFrameStep()));
    frameForward?.addEventListener('click', () => stepThumbnailVideo(getThumbnailFrameStep()));
    secondBack?.addEventListener('click', () => stepThumbnailVideo(-getThumbnailSecondStep()));
    secondForward?.addEventListener('click', () => stepThumbnailVideo(getThumbnailSecondStep()));
    fiveSecondBack?.addEventListener('click', () => stepThumbnailVideo(-5));
    fiveSecondForward?.addEventListener('click', () => stepThumbnailVideo(5));
    fiveMinuteBack?.addEventListener('click', () => stepThumbnailVideo(-300));
    fiveMinuteForward?.addEventListener('click', () => stepThumbnailVideo(300));
    minuteBack?.addEventListener('click', () => stepThumbnailVideo(-60));
    minuteForward?.addEventListener('click', () => stepThumbnailVideo(60));
    captureButton?.addEventListener('click', () => captureCurrentThumbnail());
    batchButton?.addEventListener('click', () => {
        if (thumbnailState.isBatchRunning) {
            thumbnailState.abortBatch = true;
            setThumbnailStatus('正在停止批量截图...');
            return;
        }
        batchCaptureThumbnails();
    });
    clearButton?.addEventListener('click', clearThumbnailCaptures);
    selectAllButton?.addEventListener('click', toggleAllThumbnailCaptures);
    sendAddButton?.addEventListener('click', () => sendSelectedThumbnailCapturesToUploadArea('image-upload-area', '添加电影'));
    sendEditButton?.addEventListener('click', () => sendSelectedThumbnailCapturesToUploadArea('edit-image-upload-area', '编辑电影'));
    downloadSelectedButton?.addEventListener('click', downloadSelectedThumbnailCaptures);
    percentInput?.addEventListener('input', () => {
        syncThumbnailPercentPreset();
        updateThumbnailBatchSummary();
    });
    presetButtons.forEach(button => {
        button.addEventListener('click', () => {
            if (percentInput) {
                percentInput.value = button.dataset.thumbnailPercent || '2';
            }
            syncThumbnailPercentPreset();
            updateThumbnailBatchSummary();
        });
    });

    video?.addEventListener('loadedmetadata', () => {
        resetThumbnailVideoControls();
        autoDetectThumbnailFps(video);
        updateThumbnailStatusForVideo();
        updateThumbnailBatchSummary();
    });
    video?.addEventListener('durationchange', updateThumbnailBatchSummary);
    video?.addEventListener('error', () => {
        setThumbnailStatus('视频无法播放，浏览器可能不支持该编码或封装格式。');
    });

    thumbnailState.initialized = true;
    syncThumbnailSourceControls();
    syncThumbnailPercentPreset();
    updateThumbnailBatchSummary();
    renderThumbnailCaptures();
}

function setThumbnailSource(source) {
    const nextSource = source === 'emby' ? 'emby' : 'local';
    const sourceChanged = thumbnailState.source !== nextSource;
    thumbnailState.source = nextSource;
    syncThumbnailSourceControls();

    if (nextSource === 'local') {
        thumbnailState.embyRequestToken += 1;
        if (thumbnailState.currentListing) {
            renderThumbnailBrowser(thumbnailState.currentListing);
        } else {
            loadThumbnailDirectory(thumbnailState.currentPath || '');
        }
        return;
    }

    thumbnailState.directoryRequestToken += 1;
    renderThumbnailEmbyResults(thumbnailState.embyResults);
    if (sourceChanged) {
        document.getElementById('thumbnail-emby-search-input')?.focus();
    }
}

function syncThumbnailSourceControls() {
    const isEmby = thumbnailState.source === 'emby';
    const localSourceButton = document.getElementById('thumbnail-source-local');
    const embySourceButton = document.getElementById('thumbnail-source-emby');
    const browserActions = document.querySelector('#thumbnailModal .thumbnail-browser-actions');
    const breadcrumbs = document.getElementById('thumbnail-breadcrumbs');
    const embySearch = document.querySelector('#thumbnailModal .thumbnail-emby-search');
    const embyInput = document.getElementById('thumbnail-emby-search-input');

    if (localSourceButton) {
        localSourceButton.classList.toggle('is-info', !isEmby);
        localSourceButton.classList.toggle('is-light', isEmby);
        localSourceButton.setAttribute('aria-pressed', isEmby ? 'false' : 'true');
    }
    if (embySourceButton) {
        embySourceButton.classList.toggle('is-info', isEmby);
        embySourceButton.classList.toggle('is-light', !isEmby);
        embySourceButton.setAttribute('aria-pressed', isEmby ? 'true' : 'false');
    }
    if (browserActions) browserActions.hidden = isEmby;
    if (breadcrumbs) breadcrumbs.hidden = isEmby;
    if (embySearch) embySearch.hidden = !isEmby;
    if (embyInput && embyInput.value !== thumbnailState.embyQuery) {
        embyInput.value = thumbnailState.embyQuery;
    }
}
function searchThumbnailEmby() {
    const input = document.getElementById('thumbnail-emby-search-input');
    const query = (input?.value || '').trim();
    thumbnailState.source = 'emby';
    thumbnailState.embyQuery = query;
    syncThumbnailSourceControls();

    if (!query) {
        thumbnailState.embyResults = [];
        renderThumbnailEmbyResults([]);
        setThumbnailStatus('请输入关键词搜索 Emby 视频');
        return;
    }

    const requestToken = ++thumbnailState.embyRequestToken;
    setThumbnailFileListLoading('正在搜索 Emby...');
    callApi(event_map.search_emby, { query })
        .then(result => {
            if (requestToken !== thumbnailState.embyRequestToken) return;
            if (!result.success) {
                throw new Error(result.message || 'Emby 搜索失败');
            }
            const items = result.data?.items || [];
            thumbnailState.embyResults = items;
            renderThumbnailEmbyResults(items);
            setThumbnailStatus(items.length ? `找到 ${items.length} 个 Emby 视频` : '未找到匹配的 Emby 视频');
        })
        .catch(error => {
            if (requestToken !== thumbnailState.embyRequestToken) return;
            thumbnailState.embyResults = [];
            const message = error.message || 'Emby 搜索失败';
            setThumbnailFileListLoading(message);
            setThumbnailStatus(message);
        });
}

function renderThumbnailEmbyResults(items = thumbnailState.embyResults) {
    syncThumbnailSourceControls();
    const list = document.getElementById('thumbnail-file-list');
    if (!list) return;
    clearElement(list);

    if (!thumbnailState.embyQuery) {
        const empty = document.createElement('div');
        empty.className = 'thumbnail-empty';
        empty.textContent = '输入关键词搜索 Emby 视频';
        list.appendChild(empty);
        return;
    }

    if (!items.length) {
        const empty = document.createElement('div');
        empty.className = 'thumbnail-empty';
        empty.textContent = '未找到匹配的 Emby 视频';
        list.appendChild(empty);
        return;
    }

    items.forEach(item => {
        list.appendChild(createThumbnailEmbyRow(item));
    });
}

function createThumbnailEmbyRow(item) {
    const videoFile = toThumbnailEmbyVideo(item);
    const row = document.createElement('div');
    row.className = 'thumbnail-file-row thumbnail-emby-row has-copy';
    row.setAttribute('role', 'button');
    row.tabIndex = videoFile.url ? 0 : -1;
    if (videoFile.name.length > 18) {
        row.classList.add('is-long-name');
    }
    if (!videoFile.url) {
        row.classList.add('is-disabled');
        row.setAttribute('aria-disabled', 'true');
    }
    if (isThumbnailVideoSelected(videoFile)) {
        row.classList.add('is-selected');
    }

    appendChildren(row, [
        createEl('span', { className: 'thumbnail-file-name' }, [
            createEl('span', { className: 'thumbnail-file-name-text', text: videoFile.name })
        ]),
        createEl('span', {
            className: 'thumbnail-file-meta',
            text: formatThumbnailEmbyMeta(item, videoFile)
        }),
        createThumbnailCopyNameButton('复制片名')
    ]);
    row.title = videoFile.name;

    const selectEmbyVideo = () => {
        if (!videoFile.url) {
            setThumbnailStatus('这个 Emby 条目没有可用播放地址');
            return;
        }
        selectThumbnailVideo(videoFile);
    };
    row.addEventListener('click', selectEmbyVideo);
    row.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            selectEmbyVideo();
        }
    });
    row.querySelector('.thumbnail-copy-name')?.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        copyThumbnailVideoFileName(videoFile.name, event.currentTarget);
    });
    return row;
}

function toThumbnailEmbyVideo(item) {
    const id = String(item?.id || '');
    const name = item?.name || 'Emby video';
    return {
        source: 'emby',
        id,
        name,
        path: id ? `emby:${id}` : `emby:${name}`,
        url: item?.streamUrl || '',
        runtimeTicks: item?.runtimeTicks || 0,
        imageUrl: item?.imageUrl || ''
    };
}

function formatThumbnailEmbyMeta(item, videoFile) {
    if (!videoFile.url) return 'Emby · 不可播放';
    const runtime = formatRuntime(item?.runtimeTicks);
    return runtime ? `Emby · ${runtime}` : 'Emby';
}

function isThumbnailVideoSelected(file) {
    const selected = thumbnailState.selectedVideo;
    if (!selected || !file) return false;
    const selectedSource = selected.source || 'local';
    const fileSource = file.source || 'local';
    if (selectedSource !== fileSource) return false;
    if (fileSource === 'emby') {
        return Boolean(selected.id && file.id && selected.id === file.id);
    }
    return Boolean(selected.path && file.path && selected.path === file.path);
}

function renderThumbnailCurrentSourceList() {
    if (thumbnailState.source === 'emby') {
        renderThumbnailEmbyResults(thumbnailState.embyResults);
    } else {
        renderThumbnailBrowser(thumbnailState.currentListing || { path: thumbnailState.currentPath, directories: [], files: [] });
    }
}
function loadThumbnailDirectory(path = '') {
    const safePath = path || '';
    thumbnailState.source = 'local';
    syncThumbnailSourceControls();
    const requestToken = ++thumbnailState.directoryRequestToken;
    setThumbnailFileListLoading();
    return callApi(event_map.list_video_files, { path: safePath })
        .then(result => {
            if (requestToken !== thumbnailState.directoryRequestToken) return;
            if (!result.success) {
                throw new Error(result.message || '读取视频目录失败');
            }
            thumbnailState.currentPath = result.path || '';
            thumbnailState.currentListing = result;
            renderThumbnailBrowser(result);
            if (result.message) {
                setThumbnailStatus(result.message);
            }
        })
        .catch(error => {
            if (requestToken !== thumbnailState.directoryRequestToken) return;
            renderThumbnailBrowser({
                path: safePath,
                parent: getThumbnailParentPath(safePath),
                directories: [],
                files: []
            });
            setThumbnailStatus(error.message || '读取视频目录失败');
        });
}

function setThumbnailFileListLoading(message = '正在读取...') {
    const list = document.getElementById('thumbnail-file-list');
    if (list) {
        const empty = document.createElement('div');
        empty.className = 'thumbnail-empty';
        empty.textContent = message;
        list.replaceChildren(empty);
    }
}

function renderThumbnailBrowser(data) {
    syncThumbnailSourceControls();
    renderThumbnailBreadcrumbs(data.path || '');
    const upButton = document.getElementById('thumbnail-up-button');
    if (upButton) {
        upButton.disabled = !(data.path || '');
    }

    const list = document.getElementById('thumbnail-file-list');
    if (!list) return;
    clearElement(list);

    const directories = data.directories || [];
    const files = data.files || [];
    if (!directories.length && !files.length) {
        const empty = document.createElement('div');
        empty.className = 'thumbnail-empty';
        empty.textContent = '当前目录没有可播放的视频文件';
        list.appendChild(empty);
        return;
    }

    directories.forEach(directory => {
        list.appendChild(createThumbnailDirectoryRow(directory));
    });
    files.forEach(file => {
        list.appendChild(createThumbnailFileRow(file));
    });
}

function renderThumbnailBreadcrumbs(path) {
    const breadcrumbs = document.getElementById('thumbnail-breadcrumbs');
    if (!breadcrumbs) return;
    clearElement(breadcrumbs);

    const rootButton = document.createElement('button');
    rootButton.type = 'button';
    rootButton.textContent = '视频库';
    rootButton.addEventListener('click', () => loadThumbnailDirectory(''));
    breadcrumbs.appendChild(rootButton);

    let acc = '';
    path.split('/').filter(Boolean).forEach(part => {
        acc = acc ? `${acc}/${part}` : part;
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = part;
        const targetPath = acc;
        button.addEventListener('click', () => loadThumbnailDirectory(targetPath));
        breadcrumbs.appendChild(button);
    });
}

function createThumbnailDirectoryRow(directory) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'thumbnail-file-row';
    if (directory.name.length > 18) {
        row.classList.add('is-long-name');
    }
    appendChildren(row, [
        createEl('span', { className: 'thumbnail-file-name' }, [
            createEl('span', { className: 'thumbnail-file-name-text', text: `/${directory.name}` })
        ]),
        createEl('span', { className: 'thumbnail-file-meta', text: '目录' })
    ]);
    row.title = directory.name;
    row.addEventListener('click', () => loadThumbnailDirectory(directory.path));
    return row;
}

function createThumbnailFileRow(file) {
    const videoFile = {
        ...file,
        source: file.source || 'local'
    };
    const row = document.createElement('div');
    row.className = 'thumbnail-file-row has-copy has-delete';
    row.setAttribute('role', 'button');
    row.tabIndex = 0;
    if (videoFile.name.length > 18) {
        row.classList.add('is-long-name');
    }
    if (isThumbnailVideoSelected(videoFile)) {
        row.classList.add('is-selected');
    }
    appendChildren(row, [
        createEl('span', { className: 'thumbnail-file-name' }, [
            createEl('span', { className: 'thumbnail-file-name-text', text: videoFile.name })
        ]),
        createEl('span', {
            className: 'thumbnail-file-meta',
            text: formatThumbnailBytes(videoFile.size)
        }),
        createThumbnailCopyNameButton('复制文件名'),
        createThumbnailDeleteFileButton()
    ]);
    row.title = videoFile.name;
    row.addEventListener('click', () => selectThumbnailVideo(videoFile));
    row.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            selectThumbnailVideo(videoFile);
        }
    });
    row.querySelector('.thumbnail-copy-name')?.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        copyThumbnailVideoFileName(videoFile.name, event.currentTarget);
    });
    row.querySelector('.thumbnail-delete-file')?.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        confirmDeleteThumbnailVideoFile(videoFile);
    });
    return row;
}

function createThumbnailCopyNameButton(ariaLabel) {
    return createEl('button', {
        className: 'thumbnail-copy-name',
        attrs: { type: 'button', 'aria-label': ariaLabel }
    }, [
        createSpriteSvg('copy-btn-icon', {
            fill: 'currentColor',
            ariaLabel: '复制'
        })
    ]);
}

function createThumbnailDeleteFileButton() {
    return createEl('button', {
        className: 'thumbnail-delete-file',
        attrs: {
            type: 'button',
            'aria-label': '删除视频文件',
            title: '删除视频文件'
        }
    }, [
        createEl('span', {
            className: 'thumbnail-delete-file-icon',
            attrs: { 'aria-hidden': 'true' }
        }, [
            createSpriteSvg('delete-btn-top-icon', { fill: 'currentColor' }),
            createSpriteSvg('delete-btn-bottom-icon', { fill: 'currentColor' })
        ])
    ]);
}

function confirmDeleteThumbnailVideoFile(videoFile) {
    showAlert({
        title: '删除视频文件',
        message: `确认永久删除“${videoFile.name}”吗？此操作无法恢复。`,
        type: 'warning',
        confirmText: '删除',
        cancelText: '取消',
        onConfirm: () => deleteThumbnailVideoFile(videoFile)
    });
}

async function deleteThumbnailVideoFile(videoFile) {
    setThumbnailStatus(`正在删除：${videoFile.name}`);

    try {
        const result = await callApi(event_map.delete_video_file, {
            path: videoFile.path,
            confirm: true
        }, 'DELETE');
        if (!result.success) {
            throw new Error(result.message || '删除视频文件失败');
        }

        clearDeletedThumbnailVideo(videoFile);
        await loadThumbnailDirectory(result.next_path ?? thumbnailState.currentPath);
        setThumbnailStatus(`已删除视频文件：${videoFile.name}`);
    } catch (error) {
        setThumbnailStatus(error.message || '删除视频文件失败');
        showAlert({
            title: '删除失败',
            message: error.message || '删除视频文件失败，请稍后重试。',
            type: 'error',
            showCancel: false
        });
    }
}

function clearDeletedThumbnailVideo(videoFile) {
    if (!thumbnailState.selectedVideo
        || thumbnailState.selectedVideo.source !== 'local'
        || thumbnailState.selectedVideo.path !== videoFile.path) {
        return;
    }

    thumbnailState.abortBatch = true;
    thumbnailState.isBatchRunning = false;
    thumbnailState.sessionToken += 1;
    thumbnailState.seekToken += 1;
    thumbnailState.stepSeekToken += 1;
    clearTimeout(thumbnailState.stepSeekTimer);
    thumbnailState.stepSeekTimer = null;
    thumbnailState.pendingStepTarget = null;
    thumbnailState.pendingStepShouldResume = false;
    thumbnailState.selectedVideo = null;

    const video = document.getElementById('thumbnail-video');
    if (video) {
        video.pause();
        video.removeAttribute('src');
        video.load();
    }

    updateThumbnailProgress(0);
    setThumbnailBatchControls(false);
    updateThumbnailBatchSummary();
}

async function copyThumbnailVideoFileName(fileName, button) {
    const copyName = getThumbnailVideoNameWithoutExtension(fileName);
    const setCopyIcon = (symbolId, stateClass) => {
        if (!button) return;
        button.classList.remove('is-success', 'is-danger');
        if (stateClass) button.classList.add(stateClass);
        button.replaceChildren(createSpriteSvg(symbolId, {
            fill: 'currentColor',
            ariaLabel: '复制'
        }));
    };

    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(copyName);
        } else {
            const textarea = document.createElement('textarea');
            textarea.value = copyName;
            textarea.style.position = 'fixed';
            textarea.style.opacity = '0';
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
        }
        setCopyIcon('copy-success-btn-icon', 'is-success');
        setThumbnailStatus(`已复制文件名：${copyName}`);
    } catch (error) {
        setCopyIcon('copy-fail-btn-icon', 'is-danger');
        setThumbnailStatus('复制文件名失败');
    } finally {
        setTimeout(() => setCopyIcon('copy-btn-icon', ''), 1200);
    }
}

function getThumbnailVideoNameWithoutExtension(fileName) {
    const normalizedName = String(fileName || '');
    const extensionIndex = normalizedName.lastIndexOf('.');
    return extensionIndex > 0 ? normalizedName.slice(0, extensionIndex) : normalizedName;
}
function selectThumbnailVideo(file) {
    const videoFile = {
        ...file,
        source: file.source || 'local'
    };
    thumbnailState.selectedVideo = videoFile;
    const video = document.getElementById('thumbnail-video');
    if (!video) return;

    thumbnailState.seekToken += 1;
    thumbnailState.stepSeekToken += 1;
    clearTimeout(thumbnailState.stepSeekTimer);
    thumbnailState.stepSeekTimer = null;
    thumbnailState.pendingStepTarget = null;
    thumbnailState.pendingStepShouldResume = false;
    video.pause();
    video.preload = 'metadata';
    video.src = videoFile.url;
    video.load();
    setThumbnailStatus(`已选择：${videoFile.name}`);
    renderThumbnailCurrentSourceList();
}

function updateThumbnailStatusForVideo() {
    const video = document.getElementById('thumbnail-video');
    if (!video || !thumbnailState.selectedVideo) return;
    setThumbnailStatus(`${thumbnailState.selectedVideo.name} · ${formatThumbnailTime(video.duration)}`, {
        preserveUnknown: true
    });
}

function setThumbnailStatus(message, options = {}) {
    const status = document.getElementById('thumbnail-status');
    if (status) {
        status.textContent = normalizeUiMessage(message, options.fallback || '操作失败。', {
            preserveUnknown: Boolean(options.preserveUnknown)
        });
    }
}

function getThumbnailParentPath(path) {
    const parts = (path || '').split('/').filter(Boolean);
    parts.pop();
    return parts.join('/');
}

function getThumbnailSecondStep() {
    return 1;
}

function getThumbnailFrameStep() {
    const fps = thumbnailState.adaptiveFps || 30;
    return Number.isFinite(fps) && fps > 0 ? 1 / fps : 1 / 30;
}

function getThumbnailPercentStep() {
    const value = parseFloat(document.getElementById('thumbnail-percent-step')?.value || '2');
    return Number.isFinite(value) && value > 0 && value <= 100 ? value : 2;
}

function resetThumbnailVideoControls() {
    thumbnailState.adaptiveFps = 30;
    syncThumbnailPercentPreset();
}

function autoDetectThumbnailFps(video) {
    thumbnailState.fpsProbeToken += 1;
    const probeToken = thumbnailState.fpsProbeToken;
    thumbnailState.adaptiveFps = 30;

    if (!video || typeof video.requestVideoFrameCallback !== 'function') {
        return;
    }

    const samples = [];
    let lastMediaTime = null;
    let isDone = false;

    const finish = () => {
        if (isDone || probeToken !== thumbnailState.fpsProbeToken) return;
        isDone = true;
        if (samples.length < 2) {
            thumbnailState.adaptiveFps = 30;
            return;
        }

        const averageDelta = samples.reduce((sum, delta) => sum + delta, 0) / samples.length;
        if (averageDelta > 0) {
            thumbnailState.adaptiveFps = Math.max(1, Math.round(1 / averageDelta));
        }
    };

    const sampleFrame = (now, metadata) => {
        if (probeToken !== thumbnailState.fpsProbeToken || isDone) return;
        if (lastMediaTime !== null) {
            const delta = metadata.mediaTime - lastMediaTime;
            if (delta > 0 && delta < 1) {
                samples.push(delta);
            }
        }
        lastMediaTime = metadata.mediaTime;
        if (samples.length >= 6) {
            finish();
        } else {
            video.requestVideoFrameCallback(sampleFrame);
        }
    };

    video.requestVideoFrameCallback(sampleFrame);
    setTimeout(finish, 1200);
}

function getThumbnailBatchTargets() {
    const video = document.getElementById('thumbnail-video');
    if (!isThumbnailVideoReady(video)) return [];

    const percentStep = getThumbnailPercentStep();
    const targets = [];
    for (let percent = percentStep; percent <= 100 + 0.0001; percent += percentStep) {
        targets.push(clampThumbnailTime(video.duration * Math.min(percent, 100) / 100, video.duration));
    }
    return targets;
}

function updateThumbnailBatchSummary() {
    const summary = document.getElementById('thumbnail-batch-summary');
    if (summary) {
        summary.textContent = '';
    }
    updateThumbnailBatchButtonLabel();
}

function getThumbnailBatchCount() {
    const video = document.getElementById('thumbnail-video');
    if (!isThumbnailVideoReady(video)) {
        return 0;
    }
    return getThumbnailBatchTargets().length;
}

function updateThumbnailBatchButtonLabel() {
    if (thumbnailState.isBatchRunning) return;
    const batchButton = document.getElementById('thumbnail-batch-capture');
    if (!batchButton) return;
    const batchCount = getThumbnailBatchCount();
    batchButton.textContent = batchCount > 0 ? `批量截图 ${batchCount} 张` : '批量截图';
}

function syncThumbnailPercentPreset() {
    const percentStep = getThumbnailPercentStep();
    document.querySelectorAll('.thumbnail-percent-preset').forEach(button => {
        const presetValue = parseFloat(button.dataset.thumbnailPercent || '0');
        button.classList.toggle('is-info', Math.abs(presetValue - percentStep) < 0.0001);
    });
}

async function stepThumbnailVideo(delta) {
    const video = document.getElementById('thumbnail-video');
    if (!isThumbnailVideoReady(video)) {
        setThumbnailStatus('请先选择可播放的视频');
        return;
    }
    const shouldResume = thumbnailState.pendingStepShouldResume || (!video.paused && !video.ended);
    const baseTime = Number.isFinite(thumbnailState.pendingStepTarget)
        ? thumbnailState.pendingStepTarget
        : video.currentTime;
    const target = clampThumbnailTime(baseTime + delta, video.duration);
    const stepToken = ++thumbnailState.stepSeekToken;

    thumbnailState.pendingStepTarget = target;
    thumbnailState.pendingStepShouldResume = shouldResume;
    clearTimeout(thumbnailState.stepSeekTimer);
    setThumbnailStatus(`准备定位：${formatThumbnailTime(target)} / ${formatThumbnailTime(video.duration)}`);

    thumbnailState.stepSeekTimer = setTimeout(() => {
        flushThumbnailStepSeek(stepToken);
    }, 60);
}

async function flushThumbnailStepSeek(stepToken) {
    if (stepToken !== thumbnailState.stepSeekToken) return;

    const video = document.getElementById('thumbnail-video');
    if (!isThumbnailVideoReady(video) || !Number.isFinite(thumbnailState.pendingStepTarget)) return;

    const target = thumbnailState.pendingStepTarget;
    const shouldResume = thumbnailState.pendingStepShouldResume;
    thumbnailState.stepSeekTimer = null;

    try {
        const completed = await seekThumbnailVideo(target);
        if (stepToken !== thumbnailState.stepSeekToken) return;
        if (thumbnailState.pendingStepTarget === target) {
            thumbnailState.pendingStepTarget = null;
        }
        thumbnailState.pendingStepShouldResume = false;
        if (shouldResume && completed) {
            video.play().catch(() => {});
        }
        setThumbnailStatus(`当前时间：${formatThumbnailTime(video.currentTime)} / ${formatThumbnailTime(video.duration)}`);
    } catch (error) {
        if (stepToken === thumbnailState.stepSeekToken) {
            thumbnailState.pendingStepTarget = null;
            thumbnailState.pendingStepShouldResume = false;
            setThumbnailStatus(error.message || '视频定位失败');
        }
    }
}

function isThumbnailVideoReady(video) {
    return Boolean(video && video.src && Number.isFinite(video.duration) && video.duration > 0);
}

function clampThumbnailTime(time, duration) {
    const maxTime = Math.max(0, duration - 0.1);
    return Math.min(Math.max(0, time), maxTime);
}

function seekThumbnailVideo(time) {
    const video = document.getElementById('thumbnail-video');
    const seekToken = ++thumbnailState.seekToken;
    return new Promise((resolve, reject) => {
        if (!video) {
            reject(new Error('视频元素不存在'));
            return;
        }
        if (Math.abs(video.currentTime - time) < 0.03) {
            resolve(true);
            return;
        }

        let timeoutId;
        const isStale = () => seekToken !== thumbnailState.seekToken;
        const cleanup = () => {
            clearTimeout(timeoutId);
            video.removeEventListener('seeked', onSeeked);
            video.removeEventListener('error', onError);
        };
        const onSeeked = () => {
            cleanup();
            resolve(!isStale());
        };
        const onError = () => {
            cleanup();
            if (isStale()) {
                resolve(false);
                return;
            }
            reject(new Error('视频定位失败'));
        };

        timeoutId = setTimeout(() => {
            cleanup();
            if (isStale()) {
                resolve(false);
                return;
            }
            reject(new Error('视频定位超时'));
        }, 8000);

        video.addEventListener('seeked', onSeeked, { once: true });
        video.addEventListener('error', onError, { once: true });
        if (typeof video.fastSeek === 'function') {
            try {
                video.fastSeek(time);
            } catch (error) {
                video.currentTime = time;
            }
        } else {
            video.currentTime = time;
        }
    });
}
function captureCurrentThumbnail(options = {}) {
    const video = document.getElementById('thumbnail-video');
    if (!isThumbnailVideoReady(video) || !video.videoWidth || !video.videoHeight) {
        if (!options.silent) {
            setThumbnailStatus('请先选择并加载可截图的视频');
        }
        return Promise.resolve(null);
    }

    const sessionToken = thumbnailState.sessionToken;
    return new Promise(resolve => {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const context = canvas.getContext('2d');
        context.drawImage(video, 0, 0, canvas.width, canvas.height);

        canvas.toBlob(blob => {
            if (sessionToken !== thumbnailState.sessionToken) {
                resolve(null);
                return;
            }
            if (!blob) {
                setThumbnailStatus('截图失败');
                resolve(null);
                return;
            }

            const currentTime = video.currentTime;
            const fileName = createThumbnailFileName(currentTime);
            const file = new File([blob], fileName, {
                type: 'image/jpeg',
                lastModified: Date.now()
            });
            file.captureTimestamp = currentTime;
            const capture = {
                id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
                file,
                url: URL.createObjectURL(file),
                time: currentTime,
                name: fileName
            };
            thumbnailState.captures.push(capture);
            renderThumbnailCaptures();
            setThumbnailStatus(`已截图：${formatThumbnailTime(currentTime)}`);
            resolve(capture);
        }, 'image/jpeg', 0.9);
    });
}

async function batchCaptureThumbnails() {
    const video = document.getElementById('thumbnail-video');
    if (!isThumbnailVideoReady(video)) {
        setThumbnailStatus('请先选择可播放的视频');
        return;
    }
    if (thumbnailState.isBatchRunning) return;

    const targets = getThumbnailBatchTargets();
    if (!targets.length) return;

    const batchSessionToken = thumbnailState.sessionToken;
    thumbnailState.isBatchRunning = true;
    thumbnailState.abortBatch = false;
    setThumbnailBatchControls(true);
    video.pause();

    try {
        for (let i = 0; i < targets.length; i++) {
            if (thumbnailState.abortBatch || batchSessionToken !== thumbnailState.sessionToken) break;
            await seekThumbnailVideo(targets[i]);
            if (thumbnailState.abortBatch || batchSessionToken !== thumbnailState.sessionToken) break;
            await captureCurrentThumbnail({ silent: true });
            if (thumbnailState.abortBatch || batchSessionToken !== thumbnailState.sessionToken) break;
            updateThumbnailProgress((i + 1) / targets.length * 100);
            setThumbnailStatus(`批量截图 ${i + 1} / ${targets.length}`);
        }
    } catch (error) {
        if (batchSessionToken === thumbnailState.sessionToken) {
            setThumbnailStatus(error.message || '批量截图失败');
        }
    } finally {
        thumbnailState.isBatchRunning = false;
        thumbnailState.abortBatch = false;
        if (batchSessionToken === thumbnailState.sessionToken) {
            setThumbnailBatchControls(false);
        }
    }
}

function setThumbnailBatchControls(isRunning) {
    const batchButton = document.getElementById('thumbnail-batch-capture');
    const progress = document.getElementById('thumbnail-batch-progress');

    if (batchButton) {
        batchButton.disabled = false;
        batchButton.classList.toggle('is-primary', !isRunning);
        batchButton.classList.toggle('is-warning', isRunning);
        if (isRunning) {
            batchButton.textContent = '停止截图';
        } else {
            updateThumbnailBatchButtonLabel();
        }
    }
    if (progress) {
        progress.style.display = isRunning ? 'block' : 'none';
        progress.value = 0;
    }
}

function updateThumbnailProgress(value) {
    const progress = document.getElementById('thumbnail-batch-progress');
    if (progress) {
        progress.value = Math.max(0, Math.min(100, value));
    }
}
function renderThumbnailCaptures() {
    const grid = document.getElementById('thumbnail-grid');
    if (!grid) return;
    clearElement(grid);

    if (!thumbnailState.captures.length) {
        const empty = document.createElement('div');
        empty.className = 'thumbnail-empty';
        empty.textContent = '截图将显示在这里';
        grid.appendChild(empty);
        updateThumbnailSelectionControls();
        return;
    }

    thumbnailState.captures.forEach(capture => {
        const isSelected = thumbnailState.selectedCaptureIds.has(capture.id);
        const item = document.createElement('div');
        item.className = `thumbnail-item${isSelected ? ' is-selected' : ''}`;
        item.draggable = true;
        item.dataset.id = capture.id;

        const image = document.createElement('img');
        image.src = capture.url;
        image.alt = capture.name;

        const timeBadge = document.createElement('span');
        timeBadge.className = 'thumbnail-item-time';
        timeBadge.textContent = formatThumbnailTime(capture.time);

        const selectButton = document.createElement('button');
        selectButton.className = 'thumbnail-select-toggle';
        selectButton.type = 'button';
        selectButton.setAttribute('aria-label', isSelected ? '取消选择' : '选择缩略图');
        selectButton.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
        selectButton.textContent = '✓';
        selectButton.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            toggleThumbnailCaptureSelection(capture.id);
        });

        const deleteButton = document.createElement('button');
        deleteButton.className = 'thumbnail-delete';
        deleteButton.type = 'button';
        deleteButton.setAttribute('aria-label', '删除');
        deleteButton.appendChild(createSpriteSvg('close-icon', {
            width: 12,
            height: 12,
            fill: 'currentColor',
            ariaLabel: '删除'
        }));
        deleteButton.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            deleteThumbnailCapture(capture.id);
        });

        item.append(image, selectButton, timeBadge, deleteButton);
        item.addEventListener('click', () => jumpThumbnailVideoToCapture(capture));
        item.addEventListener('dragstart', event => startThumbnailDrag(event, capture, item));
        item.addEventListener('dragend', () => {
            setThumbnailDraggingState([], false);
            setTimeout(clearThumbnailDragCache, 0);
        });
        grid.appendChild(item);
    });
    updateThumbnailSelectionControls();
}

function startThumbnailDrag(event, capture, item) {
    const captures = getThumbnailDragCaptures(capture);
    setThumbnailDraggingState(captures.map(item => item.id), true);
    window.currentDraggedThumbnailFiles = captures.map(item => item.file);
    window.currentDraggedThumbnailFile = captures.length === 1 ? captures[0].file : null;
    event.dataTransfer.effectAllowed = 'copy';
    captures.forEach(item => {
        try {
            event.dataTransfer.items.add(item.file);
        } catch (error) {
            // Some browsers do not allow adding File objects during dragstart.
        }
    });
    event.dataTransfer.setData('text/plain', captures.map(item => item.name).join('\n'));
    event.dataTransfer.setData('text/uri-list', captures.map(item => item.url).join('\n'));
    event.dataTransfer.setData('DownloadURL', `${captures[0].file.type}:${captures[0].name}:${captures[0].url}`);
}

function toggleThumbnailCaptureSelection(captureId) {
    if (thumbnailState.selectedCaptureIds.has(captureId)) {
        thumbnailState.selectedCaptureIds.delete(captureId);
    } else {
        thumbnailState.selectedCaptureIds.add(captureId);
    }
    renderThumbnailCaptures();
}

function toggleAllThumbnailCaptures() {
    if (!thumbnailState.captures.length) return;

    const allSelected = thumbnailState.captures.every(capture => thumbnailState.selectedCaptureIds.has(capture.id));
    thumbnailState.selectedCaptureIds.clear();
    if (!allSelected) {
        thumbnailState.captures.forEach(capture => thumbnailState.selectedCaptureIds.add(capture.id));
    }
    renderThumbnailCaptures();
}

function updateThumbnailSelectionControls() {
    const clearButton = document.getElementById('thumbnail-clear-captures');
    const selectAllButton = document.getElementById('thumbnail-select-all');
    const selectedCount = document.getElementById('thumbnail-selected-count');
    const sendAddButton = document.getElementById('thumbnail-send-add');
    const sendEditButton = document.getElementById('thumbnail-send-edit');
    const downloadSelectedButton = document.getElementById('thumbnail-download-selected');
    const totalCount = thumbnailState.captures.length;
    const validIds = new Set(thumbnailState.captures.map(capture => capture.id));

    thumbnailState.selectedCaptureIds.forEach(id => {
        if (!validIds.has(id)) {
            thumbnailState.selectedCaptureIds.delete(id);
        }
    });

    const selectedTotal = thumbnailState.selectedCaptureIds.size;
    const hasSelected = selectedTotal > 0;
    const allSelected = totalCount > 0 && selectedTotal === totalCount;
    if (clearButton) {
        clearButton.disabled = totalCount === 0;
    }
    if (selectAllButton) {
        selectAllButton.disabled = totalCount === 0;
        selectAllButton.textContent = allSelected ? '取消全选' : '全选';
        selectAllButton.classList.toggle('is-light', !allSelected);
    }
    if (selectedCount) {
        selectedCount.textContent = `已选 ${selectedTotal} 张`;
    }
    if (sendAddButton) {
        sendAddButton.disabled = !hasSelected || typeof window['addimage-upload-areaFiles'] !== 'function';
    }
    if (sendEditButton) {
        const editModalOpen = isThumbnailEditModalOpen();
        sendEditButton.disabled = !hasSelected || !editModalOpen || typeof window['addedit-image-upload-areaFiles'] !== 'function';
        sendEditButton.title = editModalOpen ? '' : '请先打开编辑电影窗口';
    }
    if (downloadSelectedButton) {
        downloadSelectedButton.disabled = !hasSelected;
    }
}

function getSelectedThumbnailCaptures() {
    return thumbnailState.captures.filter(capture => thumbnailState.selectedCaptureIds.has(capture.id));
}

function isThumbnailEditModalOpen() {
    return document.getElementById('editModal')?.classList.contains('is-active') || false;
}
function sendSelectedThumbnailCapturesToUploadArea(areaId, label) {
    const selectedCaptures = getSelectedThumbnailCaptures();
    if (!selectedCaptures.length) {
        showAlert({
            title: '请选择缩略图',
            message: '请先选中需要复用的缩略图。',
            type: 'warning',
            showCancel: false
        });
        return;
    }

    if (areaId === 'edit-image-upload-area' && !isThumbnailEditModalOpen()) {
        showAlert({
            title: '编辑窗口未打开',
            message: '请先打开要编辑的电影，再把缩略图加入编辑电影图片区。',
            type: 'warning',
            showCancel: false
        });
        updateThumbnailSelectionControls();
        return;
    }

    const addFiles = window[`add${areaId}Files`];
    if (typeof addFiles !== 'function') {
        showAlert({
            title: '加入失败',
            message: `${label}图片区还没有准备好，请稍后再试。`,
            type: 'error',
            showCancel: false
        });
        updateThumbnailSelectionControls();
        return;
    }

    addFiles(selectedCaptures.map(capture => capture.file));
    setThumbnailStatus(`已加入 ${selectedCaptures.length} 张缩略图到${label}图片区`);
    showAlert({
        title: '已加入',
        message: `已将 ${selectedCaptures.length} 张缩略图加入${label}图片区。`,
        type: 'success',
        showCancel: false
    });
}

function downloadSelectedThumbnailCaptures() {
    const selectedCaptures = getSelectedThumbnailCaptures();
    if (!selectedCaptures.length) {
        showAlert({
            title: '请选择缩略图',
            message: '请先选中需要下载的缩略图。',
            type: 'warning',
            showCancel: false
        });
        return;
    }

    selectedCaptures.forEach(capture => {
        const link = document.createElement('a');
        link.href = capture.url;
        link.download = capture.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
    });

    setThumbnailStatus(`已开始下载 ${selectedCaptures.length} 张缩略图`);
    showAlert({
        title: '开始下载',
        message: `已触发 ${selectedCaptures.length} 张缩略图下载，移动端浏览器可能会逐个确认或保存。`,
        type: 'success',
        showCancel: false
    });
}

function getThumbnailDragCaptures(capture) {
    if (thumbnailState.selectedCaptureIds.has(capture.id)) {
        const selectedCaptures = thumbnailState.captures.filter(item => thumbnailState.selectedCaptureIds.has(item.id));
        return selectedCaptures.length ? selectedCaptures : [capture];
    }
    return [capture];
}

function setThumbnailDraggingState(captureIds, isDragging) {
    document.querySelectorAll('.thumbnail-item.dragging').forEach(item => {
        item.classList.remove('dragging');
    });
    if (!isDragging) return;

    const idSet = new Set(captureIds);
    document.querySelectorAll('.thumbnail-item').forEach(item => {
        item.classList.toggle('dragging', idSet.has(item.dataset.id));
    });
}

function clearThumbnailDragCache() {
    window.currentDraggedThumbnailFile = null;
    window.currentDraggedThumbnailFiles = [];
    window.currentDraggedThumbnailFilesPromise = null;
}

async function jumpThumbnailVideoToCapture(capture) {
    const video = document.getElementById('thumbnail-video');
    if (!capture || !isThumbnailVideoReady(video)) return;

    video.pause();
    try {
        await seekThumbnailVideo(clampThumbnailTime(capture.time, video.duration));
        setThumbnailStatus(`已跳转：${formatThumbnailTime(video.currentTime)} / ${formatThumbnailTime(video.duration)}`);
    } catch (error) {
        setThumbnailStatus(error.message || '视频定位失败');
    }
}

function deleteThumbnailCapture(captureId) {
    const index = thumbnailState.captures.findIndex(capture => capture.id === captureId);
    if (index === -1) return;
    URL.revokeObjectURL(thumbnailState.captures[index].url);
    thumbnailState.captures.splice(index, 1);
    thumbnailState.selectedCaptureIds.delete(captureId);
    renderThumbnailCaptures();
}

function clearThumbnailCaptures() {
    thumbnailState.captures.forEach(capture => URL.revokeObjectURL(capture.url));
    thumbnailState.captures = [];
    thumbnailState.selectedCaptureIds.clear();
    clearThumbnailDragCache();
    renderThumbnailCaptures();
}

function createThumbnailFileName(time) {
    const sourceName = thumbnailState.selectedVideo?.name || 'video';
    const baseName = sourceName.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_');
    return `${baseName}_${time.toFixed(2)}s.jpg`;
}

function formatThumbnailBytes(bytes) {
    if (!Number.isFinite(bytes)) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

function formatThumbnailTime(value) {
    if (!Number.isFinite(value)) return '00:00';
    const totalSeconds = Math.max(0, value);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = Math.floor(totalSeconds % 60);
    const fraction = Math.floor((totalSeconds % 1) * 100);
    const base = hours > 0
        ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
        : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    return `${base}.${String(fraction).padStart(2, '0')}`;
}
function initImageUpload() {
    // 为添加和编辑表单分别初始化上传区域
    initUploadArea('image-upload-area', 'image-input');
    initUploadArea('edit-image-upload-area', 'edit-image-input');
}

function initUploadArea(areaId, inputId) {
    const uploadArea = document.getElementById(areaId);
    if (!uploadArea) return; // 确保元素存在

    const imageInput = document.getElementById(inputId);
    const previewContainer = uploadArea.querySelector('.image-preview-container');
    const uploadPlaceholder = uploadArea.querySelector('.upload-placeholder');
    let uploadedFiles = []; // 存储文件对象
    let isPreviewDragging = false; // 预览图拖拽状态标记
    
    // 更新上传区域显示状态
    function updateUploadArea() {
        uploadPlaceholder.style.display = uploadedFiles.length > 0 ? 'none' : 'block';
    }

    // 更新所有预览项的索引
    function updatePreviewIndexes() {
        const items = previewContainer.querySelectorAll('.preview-item');
        items.forEach((item, index) => {
            item.dataset.index = index;
        });
    }

    // 处理新文件
    function handleNewFiles(newFiles) {
        // 图片文件验证
        const validFiles = newFiles.filter(file => file.type.startsWith('image/'));
        
        if (validFiles.length === 0) {
            showAlert({
                title: '操作失败',
                message: '请选择图片文件',
                type: 'warning',
                showCancel: false
            });
            return;
        }
        
        // 过滤掉重复文件
        const fileIdentifiers = uploadedFiles.map(f => `${f.name}-${f.size}-${f.type}`);
        const uniqueFiles = validFiles.filter(file => 
            !fileIdentifiers.includes(`${file.name}-${file.size}-${file.type}`)
        );
        
        if (uniqueFiles.length === 0) {
            showAlert({
                title: '操作失败',
                message: '所选图片已存在',
                type: 'warning',
                showCancel: false
            });
            return;
        }

        uniqueFiles.forEach(file => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const index = uploadedFiles.length;
                uploadedFiles.push(file);
                addImagePreview(e.target.result, uploadArea, index);
                updatePreviewIndexes();
                updateUploadArea();
            };
            reader.readAsDataURL(file);
        });
    }

    /* PC端使用的是HTML5原生拖放API(dragstart、dragover、drop等事件)。
    在uploadArea的drop事件处理中已经包含了文件数组顺序的更新逻辑。 
    而移动端使用的是触摸事件(touchstart、touchmove、touchend)来模拟拖放行为。
    在touchmove(handleDragOver)中只改变了DOM元素的位置，没有同步更新文件数组的顺序。
    所以需要在touchend中添加文件数组顺序更新的逻辑，使移动端的行为与PC端保持一致。*/

    // 预览图拖拽事件 - 开始
    previewContainer.addEventListener('dragstart', (e) => {
        if (e.target.closest('.preview-item')) {
            isPreviewDragging = true;
            e.target.closest('.preview-item').classList.add('dragging');
        }
    });
    // 移动端预览图拖拽事件 - 开始
    previewContainer.addEventListener('touchstart', (e) => {
        if (e.target.closest('.preview-item')) {
            isPreviewDragging = true;
            e.target.closest('.preview-item').classList.add('dragging');
        }
    }, { passive: true });
    // 预览图拖拽事件 - 结束
    previewContainer.addEventListener('dragend', () => {
        isPreviewDragging = false;
        const dragItem = previewContainer.querySelector('.dragging');
        if (dragItem) dragItem.classList.remove('dragging');
    });
    // 移动端预览图拖拽事件 - 结束
    previewContainer.addEventListener('touchend', () => {
        isPreviewDragging = false;
        const dragItem = previewContainer.querySelector('.dragging');
        if (dragItem) {
            dragItem.classList.remove('dragging');
            // 确保在触摸结束时再次同步文件顺序
            const items = [...previewContainer.querySelectorAll('.preview-item')];
            const finalUploadedFiles = [];
            items.forEach(item => {
                const oldIndex = parseInt(item.dataset.index);
                if (uploadedFiles[oldIndex]) {
                    finalUploadedFiles.push(uploadedFiles[oldIndex]);
                }
            });
            uploadedFiles = finalUploadedFiles;
            updatePreviewIndexes();
        }
    }, { passive: true });
    // 预览图拖拽事件 - 移动
    previewContainer.addEventListener('dragover', handleDragOver);
    // 移动端预览图拖拽事件 - 移动
    previewContainer.addEventListener('touchmove', handleDragOver);

    function handleDragOver(e) {
        e.preventDefault();
        if (!isPreviewDragging) return;
    
        const clientX = e.clientX || e.touches[0].clientX;
        const clientY = e.clientY || e.touches[0].clientY;
    
        const draggingItem = previewContainer.querySelector('.dragging');
        if (!draggingItem) return;
    
        const afterElement = getDragAfterElement(previewContainer, clientX, clientY);
        if (afterElement) {
            previewContainer.insertBefore(draggingItem, afterElement);
        } else {
            previewContainer.appendChild(draggingItem);
        }
    }

    // 删除预览图片的处理
    previewContainer.addEventListener('click', (e) => {
        // 检查点击的是否是删除按钮或其子元素(SVG图标)
        const deleteButton = e.target.closest('.delete-image');
        if (!deleteButton) return;

        e.preventDefault();  // 阻止默认行为
        e.stopPropagation(); // 阻止事件冒泡
        const previewItem = deleteButton.closest('.preview-item');
        if (previewItem) {
            // 更新uploadedFiles数组
            const index = Array.from(previewContainer.children).indexOf(previewItem);
            uploadedFiles.splice(index, 1);
            previewItem.remove();
            updatePreviewIndexes();
            updateUploadArea();
        }
    });

    // 点击上传
    uploadArea.addEventListener('click', () => {
        imageInput.click();
    });

    // 拖放处理
    uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (!isPreviewDragging) {
            uploadArea.classList.add('dragover');
        }
    });
    
    uploadArea.addEventListener('dragleave', () => {
        if (!isPreviewDragging) {
            uploadArea.classList.remove('dragover');
        }
    });
    
    uploadArea.addEventListener('drop', async (e) => {
        e.preventDefault();
        if (isPreviewDragging) {
            const draggingItem = previewContainer.querySelector('.dragging');
            if (!draggingItem) return;

            const fromIndex = parseInt(draggingItem.dataset.index);
            const items = [...previewContainer.querySelectorAll('.preview-item')];
            const toIndex = items.indexOf(draggingItem);

            if (fromIndex !== toIndex) {
                const [movedFile] = uploadedFiles.splice(fromIndex, 1);
                uploadedFiles.splice(toIndex, 0, movedFile);

                items.forEach((item, index) => {
                    item.dataset.index = index;
                });
            }
        } else {
            uploadArea.classList.remove('dragover');
            if (window.currentDraggedThumbnailFilesPromise && typeof window.currentDraggedThumbnailFilesPromise.then === 'function') {
                try {
                    const files = await window.currentDraggedThumbnailFilesPromise;
                    if (Array.isArray(files) && files.length) {
                        handleNewFiles(files);
                    }
                } catch (error) {
                    showAlert({
                        title: '加入失败',
                        message: error.message || '无法导入拖放图片',
                        type: 'error',
                        showCancel: false
                    });
                }
                return;
            }
            if (Array.isArray(window.currentDraggedThumbnailFiles) && window.currentDraggedThumbnailFiles.length) {
                handleNewFiles(window.currentDraggedThumbnailFiles);
                return;
            }
            if (window.currentDraggedThumbnailFile) {
                handleNewFiles([window.currentDraggedThumbnailFile]);
                return;
            }
            handleNewFiles(Array.from(e.dataTransfer.files)); // 排除重复文件
        }
    });
    
    // 文件选择处理
    imageInput.addEventListener('change', () => {
        // 排除重复文件
        handleNewFiles(Array.from(imageInput.files));
    });
    
    // 重置函数
    window[`reset${areaId}`] = () => {
        uploadedFiles = [];
        clearElement(previewContainer);
        uploadPlaceholder.style.display = 'block';
        imageInput.value = '';
    };

    // 将uploadedFiles暴露给表单使用
    window[`get${areaId}Files`] = () => uploadedFiles;
    window[`add${areaId}Files`] = (files) => handleNewFiles(Array.from(files || []));
}

// 添加预览图片
function addImagePreview(imageData, uploadArea, index) {
    const previewContainer = uploadArea.querySelector('.image-preview-container');
    const previewItem = document.createElement('div');
    previewItem.className = 'preview-item';
    previewItem.dataset.index = index;
    previewItem.draggable = true; // 允许拖拽

    appendChildren(previewItem, [
        createEl('img', { attrs: { src: imageData, alt: '预览图' } }),
        createEl('button', {
            className: 'delete-image',
            attrs: { type: 'button' }
        }, [
            createSpriteSvg('close-icon', {
                width: 12,
                height: 12,
                fill: 'currentColor',
                ariaLabel: '删除'
            })
        ])
    ]);
    
    // 拖拽事件
    previewItem.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', index);
        previewItem.classList.add('dragging');
    });

    previewItem.addEventListener('dragend', () => {
        previewItem.classList.remove('dragging');
    });

    previewContainer.appendChild(previewItem);
}
// 添加图片查看器相关函数
let currentImageIndex = 0;
let currentImages = [];
let currentImageMovieTitle = '';
const IMAGE_VIEWER_WIDTH_RATIO = 3 / 5;
const IMAGE_VIEWER_MAX_HEIGHT_RATIO = 0.9;
const IMAGE_VIEWER_MOBILE_BREAKPOINT = 768;

function setImageViewerModalWidth() {
    const modal = document.getElementById('imageViewerModal');
    const modalCard = modal?.querySelector('.modal-card');
    if (!modalCard) return;

    const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    modalCard.style.width = viewportWidth <= IMAGE_VIEWER_MOBILE_BREAKPOINT
        ? '90%'
        : `${Math.round(viewportWidth * IMAGE_VIEWER_WIDTH_RATIO)}px`;
    modalCard.style.height = 'auto';
    modalCard.style.maxHeight = `${Math.round(viewportHeight * IMAGE_VIEWER_MAX_HEIGHT_RATIO)}px`;
    modalCard.style.overflow = 'hidden';
    modalCard.style.overflowY = 'hidden';
}

function centerImageViewerModal() {
    const modal = document.getElementById('imageViewerModal');
    const modalCard = modal?.querySelector('.modal-card');
    if (!modalCard || !modal.classList.contains('is-active')) return;

    const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const modalWidth = modalCard.offsetWidth;
    const modalHeight = modalCard.offsetHeight;

    modalCard.style.left = `${Math.max(0, (viewportWidth - modalWidth) / 2)}px`;
    modalCard.style.top = `${Math.max(0, (viewportHeight - modalHeight) / 2)}px`;
}

function getImageViewerMaxBodyHeight(modal, modalCard) {
    const header = modal.querySelector('.modal-card-head');
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const maxModalHeight = Math.round(viewportHeight * IMAGE_VIEWER_MAX_HEIGHT_RATIO);
    const headerHeight = header ? header.offsetHeight : 0;

    modalCard.style.maxHeight = `${maxModalHeight}px`;
    modalCard.style.overflow = 'hidden';
    modalCard.style.overflowY = 'hidden';

    return Math.max(1, maxModalHeight - headerHeight);
}

function resizeImageViewerImage() {
    const modal = document.getElementById('imageViewerModal');
    const modalCard = modal?.querySelector('.modal-card');
    const modalBody = modal?.querySelector('.modal-card-body');
    const viewer = modal?.querySelector('.viewer-image');
    const video = modal?.querySelector('.image-viewer-emby-video');
    const container = modal?.querySelector('.image-viewer-container');
    const scrollContainer = modal?.querySelector('.image-viewer-scroll');
    const strip = modal?.querySelector('.image-viewer-strip');

    if (!modalCard || !modalBody || !viewer || !video || !container || !scrollContainer) return;

    const isVideoMode = container.classList.contains('is-video-mode');
    if (!isVideoMode && (!viewer.naturalWidth || !viewer.naturalHeight)) return;

    const displayWidth = scrollContainer.clientWidth || container.clientWidth || modalCard.clientWidth;
    if (!displayWidth) return;

    const idealMediaHeight = isVideoMode
        ? Math.round(displayWidth * 9 / 16)
        : Math.round(displayWidth * viewer.naturalHeight / viewer.naturalWidth);
    const stripHeight = strip && !strip.hidden ? strip.offsetHeight : 0;
    const imagePaneHeight = Math.min(
        idealMediaHeight,
        Math.max(1, getImageViewerMaxBodyHeight(modal, modalCard) - stripHeight)
    );
    const bodyHeight = imagePaneHeight + stripHeight;

    modalBody.style.height = `${bodyHeight}px`;
    modalBody.style.maxHeight = `${bodyHeight}px`;
    container.style.height = `${imagePaneHeight}px`;
    scrollContainer.style.height = '100%';
    viewer.style.width = '100%';
    viewer.style.height = `${idealMediaHeight}px`;
    video.style.width = '100%';
    video.style.height = `${imagePaneHeight}px`;
    centerImageViewerModal();
}

function resetImageViewerScroll() {
    const scrollContainer = document.getElementById('imageViewerModal')?.querySelector('.image-viewer-scroll');
    if (scrollContainer) {
        scrollContainer.scrollTop = 0;
        scrollContainer.scrollLeft = 0;
    }
}

function scheduleImageViewerResize() {
    requestAnimationFrame(() => {
        resizeImageViewerImage();
        requestAnimationFrame(resizeImageViewerImage);
    });
}
function openImageViewer(imageFilenames, movieTitle) {
    stopImageViewerEmbyPlayback();
    currentImageIndex = 0;
    currentImages = [];
    currentImageMovieTitle = movieTitle || '';
    
    currentImages = imageFilenames.split(',').filter(name => name.trim());

    const modal = document.getElementById('imageViewerModal');
    setImageViewerModalWidth();
    modal.querySelector('.modal-card-title').textContent = `查看图片：${movieTitle}`;
    
    updateViewerImage();
    ModalManager.open('imageViewerModal');
    scheduleImageViewerResize();
}

function parseImageCaptureTimestamp(filename) {
    const match = String(filename || '').match(/__at-(\d+(?:\.\d{1,2})?)s\.webp$/i);
    if (!match) return null;
    const timestamp = Number(match[1]);
    return Number.isFinite(timestamp) && timestamp >= 0 ? timestamp : null;
}

function formatImageCaptureTimestamp(seconds) {
    const totalSeconds = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const remainingSeconds = totalSeconds % 60;
    return [hours, minutes, remainingSeconds]
        .map(value => String(value).padStart(2, '0'))
        .join(':');
}

function isImageViewerVideoMode() {
    return document.querySelector('#imageViewerModal .image-viewer-container')?.classList.contains('is-video-mode') || false;
}

function enterImageViewerVideoMode() {
    const modal = document.getElementById('imageViewerModal');
    const container = modal?.querySelector('.image-viewer-container');
    const viewer = modal?.querySelector('.viewer-image');
    const video = modal?.querySelector('.image-viewer-emby-video');
    const timecode = modal?.querySelector('.image-viewer-timecode');
    const returnButton = modal?.querySelector('.image-viewer-video-return');
    if (!container || !viewer || !video) return;

    container.classList.add('is-video-mode');
    viewer.hidden = true;
    video.hidden = false;
    if (timecode) timecode.hidden = true;
    if (returnButton) returnButton.hidden = false;
    scheduleImageViewerResize();
}

function leaveImageViewerVideoMode() {
    const modal = document.getElementById('imageViewerModal');
    const container = modal?.querySelector('.image-viewer-container');
    const viewer = modal?.querySelector('.viewer-image');
    const video = modal?.querySelector('.image-viewer-emby-video');
    const returnButton = modal?.querySelector('.image-viewer-video-return');
    container?.classList.remove('is-video-mode');
    if (viewer) viewer.hidden = false;
    if (video) video.hidden = true;
    if (returnButton) returnButton.hidden = true;
}

function stopImageViewerEmbyPlayback() {
    const video = document.querySelector('#imageViewerModal .image-viewer-emby-video');
    releaseEmbyVideo(video);
    if (currentEmbyPlaybackContext?.target === 'viewer') {
        currentEmbyPlaybackContext = null;
    }
    leaveImageViewerVideoMode();
}

function exitImageViewerVideoMode() {
    stopImageViewerEmbyPlayback();
    updateViewerImage();
}

function seekImageViewerEmbyPlayback(timestamp) {
    const context = currentEmbyPlaybackContext;
    if (!context || context.target !== 'viewer' || !context.video) return false;
    context.startTimestamp = Math.max(0, Number(timestamp) || 0);
    const duration = Number(context.video.duration);
    context.video.currentTime = Number.isFinite(duration)
        ? Math.min(context.startTimestamp, Math.max(0, duration))
        : context.startTimestamp;
    context.video.play().catch(() => {});
    return true;
}

async function playImageCaptureInEmby() {
    const timecode = document.querySelector('#imageViewerModal .image-viewer-timecode');
    const timestamp = Number(timecode?.dataset.timestamp);
    if (!currentImageMovieTitle || !Number.isFinite(timestamp) || timestamp < 0 || !timecode) return;

    timecode.disabled = true;
    try {
        const result = await callApi(event_map.resolve_movie_emby_playback, {
            title: currentImageMovieTitle
        });
        if (!result.success) throw new Error(result.message || '无法获取 Emby 播放信息。');

        const data = result.data || {};
        if (data.status === 'linked' && data.playback?.streamUrl) {
            rememberMovieEmbyLink(currentImageMovieTitle, data.playback.id);
            openImageViewerEmbyPlayer(data.playback.streamUrl, data.playback.name || currentImageMovieTitle, timestamp, {
                movieTitle: currentImageMovieTitle,
                itemId: data.playback.id
            });
            return;
        }
        if (data.status === 'candidates') {
            rememberMovieEmbyLink(currentImageMovieTitle, null);
            openEmbyLinkSelection(currentImageMovieTitle, timestamp, data.candidates || [], {
                playbackTarget: 'viewer'
            });
            return;
        }
        throw new Error('未找到匹配的 Emby 电影。');
    } catch (error) {
        showAlert({
            title: 'Emby',
            message: error.message || '无法启动 Emby 播放。',
            type: 'warning',
            showCancel: false
        });
    } finally {
        timecode.disabled = false;
    }
}

function updateViewerImage() {
    const modal = document.getElementById('imageViewerModal');
    const viewer = modal.querySelector('.viewer-image');
    const prevButton = modal.querySelector('.nav-button.prev');
    const nextButton = modal.querySelector('.nav-button.next');
    const counter = modal.querySelector('.image-counter');
    const timecode = modal.querySelector('.image-viewer-timecode');
    
    viewer.onload = scheduleImageViewerResize;
    resetImageViewerScroll();
    viewer.style.height = 'auto';
    viewer.src = buildImageUrl(currentImages[currentImageIndex]);
    if (viewer.complete) {
        scheduleImageViewerResize();
    }

    const captureTimestamp = parseImageCaptureTimestamp(currentImages[currentImageIndex]);
    if (timecode) {
        timecode.hidden = captureTimestamp === null;
        timecode.disabled = false;
        if (captureTimestamp !== null) {
            timecode.dataset.timestamp = String(captureTimestamp);
            timecode.textContent = formatImageCaptureTimestamp(captureTimestamp);
        } else {
            delete timecode.dataset.timestamp;
            clearElement(timecode);
        }
    }
    
    // 只有多张图片时才显示计数器
    counter.style.display = currentImages.length > 1 ? 'block' : 'none';
    
    // 根据图片位置和数量控制导航按钮
    prevButton.style.display = currentImages.length > 1 && currentImageIndex > 0 ? 'flex' : 'none';
    nextButton.style.display = currentImages.length > 1 && currentImageIndex < currentImages.length - 1 ? 'flex' : 'none';
    renderImageViewerStrip();
    
    if (currentImages.length > 1) {
        updateImageCounter();
    }
}

function updateImageViewerNavigationState() {
    const modal = document.getElementById('imageViewerModal');
    const prevButton = modal?.querySelector('.nav-button.prev');
    const nextButton = modal?.querySelector('.nav-button.next');
    const counter = modal?.querySelector('.image-counter');
    if (!prevButton || !nextButton || !counter) return;
    counter.style.display = currentImages.length > 1 ? 'block' : 'none';
    prevButton.style.display = currentImages.length > 1 && currentImageIndex > 0 ? 'flex' : 'none';
    nextButton.style.display = currentImages.length > 1 && currentImageIndex < currentImages.length - 1 ? 'flex' : 'none';
    if (currentImages.length > 1) updateImageCounter();
}

function setImageViewerIndex(index) {
    const nextIndex = Number(index);
    if (!Number.isInteger(nextIndex) || nextIndex < 0 || nextIndex >= currentImages.length || nextIndex === currentImageIndex) return;
    currentImageIndex = nextIndex;
    const captureTimestamp = parseImageCaptureTimestamp(currentImages[currentImageIndex]);
    if (isImageViewerVideoMode() && captureTimestamp !== null && seekImageViewerEmbyPlayback(captureTimestamp)) {
        renderImageViewerStrip();
        updateImageViewerNavigationState();
        return;
    }
    if (isImageViewerVideoMode()) {
        stopImageViewerEmbyPlayback();
    }
    updateViewerImage();
}
function renderImageViewerStrip() {
    const modal = document.getElementById('imageViewerModal');
    const strip = modal?.querySelector('.image-viewer-strip');
    if (!strip) return;

    clearElement(strip);
    const hasNavigation = currentImages.length > 1;
    strip.hidden = !hasNavigation;
    if (!hasNavigation) return;

    currentImages.forEach((filename, index) => {
        const isActive = index === currentImageIndex;
        const thumbnailImage = createEl('img', { attrs: { alt: `图片 ${index + 1}` } });
        prepareDeferredImage(thumbnailImage, buildImageUrl(filename, 'cover'));
        const button = createEl('button', {
            className: `image-viewer-thumb${isActive ? ' is-active' : ''}`,
            attrs: {
                type: 'button',
                'aria-label': `查看图片 ${index + 1}`,
                'aria-current': isActive ? 'true' : 'false'
            },
            dataset: { index: String(index) }
        }, [thumbnailImage]);
        button.addEventListener('click', () => setImageViewerIndex(index));
        strip.appendChild(button);
    });

    requestAnimationFrame(() => {
        strip.querySelector('.image-viewer-thumb.is-active')?.scrollIntoView({
            block: 'nearest',
            inline: 'center'
        });
    });
}
function updateImageCounter() {
    const counter = document.getElementById('imageViewerModal').querySelector('.image-counter');
    counter.textContent = `${currentImageIndex + 1} / ${currentImages.length}`;
}
function closeImageViewer() {
    stopImageViewerEmbyPlayback();
    currentImageMovieTitle = '';
    ModalManager.close('imageViewerModal');
}
function showPrevImage() {
    if (currentImageIndex > 0) {
        setImageViewerIndex(currentImageIndex - 1);
    }
}
function showNextImage() {
    if (currentImageIndex < currentImages.length - 1) {
        setImageViewerIndex(currentImageIndex + 1);
    }
}

// 添加电影的表单提交处理
document.getElementById('add-movie-form').addEventListener('submit', async function(e) {
    e.preventDefault();
    const formData = new FormData(this);
    const messageDiv = document.getElementById('add-movie-message');
    
    try {
        const files = window[`getimage-upload-areaFiles`]() || [];
        const uploadedFiles = [];

        // 获取当前预览容器中的顺序
        const previewItems = document.querySelectorAll('#image-upload-area .preview-item');
        for(const item of previewItems) {
            const index = parseInt(item.dataset.index);
            const file = files[index];

            // 上传所有图片并收集文件名
            const imageFormData = new FormData();
            imageFormData.append('image', file);
            imageFormData.append('title', formData.get('title'));
            appendCaptureTimestampToUpload(imageFormData, file);
            
            const result = await fetch('/api', {
                method: 'POST',
                headers: window.getCsrfHeaders ? window.getCsrfHeaders() : {},
                body: imageFormData
            }).then(res => res.json());

            if(result.success) {
                uploadedFiles.push(result.filename);
            } else {
                showAlert({
                    title: '上传失败',
                    message: result.message || '图片上传失败',
                    type: 'error',
                    showCancel: false
                });
            }
        }

        // 构建提交数据
        const data = {
            title: formData.get('title'),
            recommended: formData.get('recommended') === '1',
            review: formData.get('review'),
            tags: Array.from(document.querySelectorAll('#add-tags .tag.is-selected'))
                        .map(tag => tag.textContent).join(','),
            ratings: collectRatings(),
            image_filenames: uploadedFiles.join(',')
        };

        // API提交电影信息
        const result = await callApi(event_map.add_movie, data);

        // 清除表单
        if (result.message) {
            setNotification(messageDiv, 'success', result.message);
            this.reset();
            document.querySelectorAll('#add-tags .tag').forEach(tag => 
                tag.classList.remove('is-selected'));
            // 重置图片上传区
            window['resetimage-upload-area']();
            //searchMovies(); 不自动搜索电影
            // 成功消息定时清除
            setTimeout(() => {
                clearElement(messageDiv);
            }, 3000);
        } else {
            setNotification(messageDiv, 'danger', result.error || '添加失败');
        }
    } catch (error) {
        setNotification(messageDiv, 'danger', normalizeUiMessage(error.message, '添加失败，请稍后重试。'));
    }
});

// 在页面加载时初始化
document.addEventListener('DOMContentLoaded', function() {
    const searchInput = document.getElementById('search-input');
    const ratingDimensionFilter = document.getElementById('rating-dimension-filter');
    const minRatingFilter = document.getElementById('min-rating-filter');
    const searchButton = document.getElementById('search-button');
    
    // 添加事件监听
    ratingDimensionFilter.addEventListener('change', searchFromControls);
    minRatingFilter.addEventListener('change', searchFromControls);
    document.querySelectorAll('#recommended-filter .tag').forEach(tag => {
        tag.addEventListener('click', () => toggleRecommendedFilter(tag));
    });
    searchButton.addEventListener('click', () => {
        debouncedSearchFromInput.cancel();
        searchFromControls();
    });
    searchInput.addEventListener('input', debouncedSearchFromInput);

    loadFilters().then(() => {
        applySearchControlsState(readSearchStateFromUrl());
        if (hasSearchStateInUrl()) {
            searchCurrentPage();
        } else {
            clearSearchView();
        }
    });

    // 快捷键监听
    searchInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
            e.preventDefault();
            debouncedSearchFromInput.cancel();
            searchFromControls();
        }
    });
    document.getElementById('wtl-input').addEventListener('keypress', function(e) {
        if (e.key === 'Enter') {
            searchWtl();
        }
    });
    document.getElementById('emby-search-input').addEventListener('keypress', function(e) {
        if (e.key === 'Enter') {
            searchEmby();
        }
    });
    document.getElementById('duplicate-input').addEventListener('keydown', function(e) {
        if (e.ctrlKey && e.key === 'Enter') {
            checkDuplicates();
        }
    });

    // ----  添加电影折叠框相关监听 ---- //
    const form = document.querySelector('#add-movie-form');
    const movieNameInput = form.querySelector('input[name="title"]'); // 修改为正确的选择器
    const collapsibleBoxes = form.querySelectorAll('.collapsible-box');

    // 点击标题栏控制折叠展开
    collapsibleBoxes.forEach(box => {
        const header = box.querySelector('.box-header');
        header.addEventListener('click', () => {
            const content = box.querySelector('.box-content');
            const icon = box.querySelector('.collapse-icon');
            
            content.classList.toggle('expanded');
            icon.classList.toggle('collapsed');
        });
    });

    // 监听输入框变化
    if (movieNameInput) {  // 添加检查
        movieNameInput.addEventListener('input', function() {
            const hasContent = this.value.trim() !== '';
            collapsibleBoxes.forEach(box => {
                const content = box.querySelector('.box-content');
                const icon = box.querySelector('.collapse-icon');
                
                if (hasContent) {
                    content.classList.add('expanded');
                    icon.classList.remove('collapsed');
                } else {
                    content.classList.remove('expanded');
                    icon.classList.add('collapsed');
                }
            });
        });
    }
});
