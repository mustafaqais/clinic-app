// ==========================================
// Clinic Master - Print Core Functions (print-core.js)
// وظائف مشتركة لجميع الأجهزة والتقارير الطبية
// ==========================================

const REP_STORAGE_KEYS = [
    'clinic_rep_custom_layout',
    'clinic_rep_layout_mobile',
    'clinic_rep_layout_tablet',
    'clinic_rep_layout_desktop',
    'clinic_rep_layout_v1'
];

function closeRxModal() {
    const modal = document.getElementById('rxModal');
    if (modal) modal.style.display = 'none';
}

function closeMedicalReportModal() {
    if (typeof activeRepDragBox !== 'undefined') {
        activeRepDragBox = null;
    }
    const modal = document.getElementById('medicalReportModal');
    if (modal) modal.style.display = 'none';
}

function setRxPaperSize(size) {
    const container = document.getElementById('rxCanvasContainer');
    if (!container) return;
    container.classList.remove('size-a4', 'size-a5');
    container.classList.add('size-' + size);
    localStorage.setItem('clinic_rx_paper_size', size);
}

function prepareRxBackground() {
    const container = document.getElementById('rxCanvasContainer');
    if (!container) return;
    let bgImg = container.querySelector('.rx-bg-img');
    const savedRxImg = (typeof currentDoctorRxImage !== 'undefined' && currentDoctorRxImage)
        ? currentDoctorRxImage
        : (localStorage.getItem('doctor_rx_template') || localStorage.getItem('clinic_rx_image') || '');

    if (!bgImg && savedRxImg) {
        bgImg = document.createElement('img');
        bgImg.src = savedRxImg;
        bgImg.className = 'rx-bg-img';
        container.insertBefore(bgImg, container.firstChild);
    } else if (bgImg && savedRxImg) {
        bgImg.src = savedRxImg;
        bgImg.style.display = 'block';
    }
}

function getActiveRepStorageKey() {
    if (typeof getReportDeviceStorageKey === 'function') {
        return getReportDeviceStorageKey();
    }
    const width = window.innerWidth;
    if (width <= 768) return 'clinic_rep_layout_mobile';
    if (width <= 1024) return 'clinic_rep_layout_tablet';
    return 'clinic_rep_layout_desktop';
}

function saveRepLayoutPositions() {
    if (typeof ensureReportDateBoxExists === 'function') {
        ensureReportDateBoxExists();
    }

    const container = document.getElementById('repCanvasContainer');
    if (!container) return;

    const cWidth = container.clientWidth || 1;
    const cHeight = container.clientHeight || 1;
    const positions = {};
    const boxes = ['repDragBoxPatient', 'repDragBoxTitle', 'repDragBoxTo', 'repDragBoxDetails'];

    boxes.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            positions[id] = {
                top: ((el.offsetTop / cHeight) * 100) + '%',
                left: ((el.offsetLeft / cWidth) * 100) + '%',
                width: 'fit-content'
            };
        }
    });

    if (typeof repFontSizes !== 'undefined') {
        positions.fontSizes = Object.assign({}, repFontSizes);
    }

    const jsonStr = JSON.stringify(positions);
    const deviceKey = getActiveRepStorageKey();

    localStorage.setItem(deviceKey, jsonStr);
    REP_STORAGE_KEYS.forEach(key => localStorage.setItem(key, jsonStr));

    if (typeof saveSettingsToCloudAndLocal === 'function') {
        saveSettingsToCloudAndLocal();
    }

    if (typeof loadRepLayoutPositions === 'function') {
        loadRepLayoutPositions();
    } else {
        loadSavedRepLayoutPositions();
    }

    alert('✨ تم حفظ أماكن وترتيب التقرير الطبي بنجاح وثبيتها نهائياً!');

    if (typeof repConfigModeActive !== 'undefined' && repConfigModeActive && typeof toggleRepConfigMode === 'function') {
        toggleRepConfigMode();
    }
}

function loadSavedRepLayoutPositions() {
    if (typeof ensureReportDateBoxExists === 'function') {
        ensureReportDateBoxExists();
    }

    const deviceKey = getActiveRepStorageKey();
    let saved = localStorage.getItem(deviceKey);

    if (!saved) {
        for (const key of REP_STORAGE_KEYS) {
            saved = localStorage.getItem(key);
            if (saved) break;
        }
    }

    if (!saved) return;

    try {
        const data = JSON.parse(saved);
        const boxes = ['repDragBoxPatient', 'repDragBoxTitle', 'repDragBoxTo', 'repDragBoxDetails'];

        boxes.forEach(id => {
            const el = document.getElementById(id);
            if (el && data[id]) {
                if (data[id].top) el.style.top = data[id].top;
                if (data[id].left) el.style.left = data[id].left;
                el.style.width = 'fit-content';
                el.style.height = 'auto';
                el.style.maxWidth = '92%';
            }
        });

        if (data.fontSizes && typeof repFontSizes !== 'undefined') {
            repFontSizes = {
                patient: data.fontSizes.patient || 15,
                title: data.fontSizes.title || 17,
                to: data.fontSizes.to || 15,
                details: data.fontSizes.details || 15
            };
        }

        if (typeof styleReportBoxLikeRx === 'function') {
            const sizes = (typeof repFontSizes !== 'undefined') ? repFontSizes : {};
            styleReportBoxLikeRx('repDragBoxPatient', 'repPatientText', sizes.patient || 15, '#b91c1c', false);
            styleReportBoxLikeRx('repDragBoxTitle', 'repTitleText', sizes.title || 17, '#000000', true);
            styleReportBoxLikeRx('repDragBoxTo', 'repToText', sizes.to || 15, '#1e3a8a', true);
            styleReportBoxLikeRx('repDragBoxDetails', 'repDetailsText', sizes.details || 15, '#000000', false);
        }
    } catch (e) {
        console.error("Error loading report layout:", e);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    loadSavedRepLayoutPositions();
});
