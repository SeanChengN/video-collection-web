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
