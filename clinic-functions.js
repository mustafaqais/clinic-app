// ==========================================
// Clinic Master System - Complete, Unified & Updated Script (v17.86 - Full Deletion Sync + Instant Notice + Auth Deletion)
// ==========================================

window.targetNodeUidForNameEdit = window.targetNodeUidForNameEdit || null;
window.targetNodeUidToDelete = window.targetNodeUidToDelete || null;
window.targetNodeEmailToDelete = window.targetNodeEmailToDelete || null;
window.targetNodeUidForAvatar = window.targetNodeUidForAvatar || null;
window.targetNodeEmailForAvatar = window.targetNodeEmailForAvatar || null;

let _doctorHeaderAvatarUnsubscribe = null;
let _accountDeletionWatcherUnsubscribe = null;
let _isForcedDeletionLogoutInProgress = false;

const FOUNDER_DELETED_NOTICE_STORAGE_KEY = 'clinic_founder_deleted_notice_msg';
const DEFAULT_FOUNDER_DELETED_MESSAGE = 'تم حذف الحساب بواسطة المؤسس';

async function invokeCloudDeleteAuthUser(uid, email = '') {
    if (!uid) return { skipped: true };
    try {
        if (typeof firebase !== 'undefined' && typeof firebase.functions === 'function') {
            const callable = firebase.functions().httpsCallable('deleteAuthUser');
            const res = await callable({ uid: String(uid), email: String(email || '') });
            return res && res.data ? res.data : { success: true };
        }
    } catch (fnErr) {
        console.warn('Cloud Function deleteAuthUser notice:', fnErr && fnErr.message ? fnErr.message : fnErr);
    }
    return { success: false };
}

async function deleteFirestoreSubcollection(colRef, batchSize = 50) {
    if (!colRef) return;
    while (true) {
        const snap = await colRef.limit(batchSize).get();
        if (snap.empty) break;
        const batch = db.batch();
        snap.docs.forEach(docSnap => batch.delete(docSnap.ref));
        await batch.commit();
        if (snap.size < batchSize) break;
    }
}

// ==========================================
// Founder Account Deletion Notice & Forced Logout Helpers
// ==========================================
function renderFounderDeletedNoticeOnAuthScreen() {
    const authScreen = document.getElementById('authScreen');
    if (!authScreen) return;

    const msg = sessionStorage.getItem(FOUNDER_DELETED_NOTICE_STORAGE_KEY) || localStorage.getItem(FOUNDER_DELETED_NOTICE_STORAGE_KEY) || '';
    let banner = document.getElementById('founderDeletedAccountBanner');

    if (!msg) {
        if (banner) banner.remove();
        return;
    }

    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'founderDeletedAccountBanner';
        banner.style.cssText = 'background:#fef2f2; color:#991b1b; border:1.5px solid #f87171; border-radius:12px; padding:12px 14px; margin-bottom:14px; font-size:0.88rem; font-weight:800; text-align:center; box-shadow:0 4px 12px rgba(220,38,38,0.12); direction:rtl;';
        const targetBox = authScreen.querySelector('.auth-card, .login-box, form') || authScreen.firstElementChild || authScreen;
        targetBox.insertBefore(banner, targetBox.firstChild);
    }

    banner.innerHTML = `<i class="fa-solid fa-user-slash" style="margin-left:6px; color:#dc2626;"></i> ${msg}`;

    sessionStorage.removeItem(FOUNDER_DELETED_NOTICE_STORAGE_KEY);
    localStorage.removeItem(FOUNDER_DELETED_NOTICE_STORAGE_KEY);
}

function triggerForcedLogoutWithFounderNotice(customMessage = DEFAULT_FOUNDER_DELETED_MESSAGE) {
    if (_isForcedDeletionLogoutInProgress) return;
    _isForcedDeletionLogoutInProgress = true;

    const finalMsg = customMessage || DEFAULT_FOUNDER_DELETED_MESSAGE;
    try {
        sessionStorage.setItem(FOUNDER_DELETED_NOTICE_STORAGE_KEY, finalMsg);
        localStorage.setItem(FOUNDER_DELETED_NOTICE_STORAGE_KEY, finalMsg);
    } catch (e) {}

    if (typeof _accountDeletionWatcherUnsubscribe === 'function') {
        try { _accountDeletionWatcherUnsubscribe(); } catch (e) {}
        _accountDeletionWatcherUnsubscribe = null;
    }
    if (typeof patientsListenerUnsubscribe === 'function') {
        try { patientsListenerUnsubscribe(); } catch (e) {}
        patientsListenerUnsubscribe = null;
    }
    if (typeof _doctorHeaderAvatarUnsubscribe === 'function') {
        try { _doctorHeaderAvatarUnsubscribe(); } catch (e) {}
        _doctorHeaderAvatarUnsubscribe = null;
    }

    if (typeof clearSharedRxCacheOnAccountSwitch === 'function') {
        clearSharedRxCacheOnAccountSwitch();
    }

    const cleanupAndShowAuth = () => {
        currentUserId = null;
        isUserSecretary = false;
        isSubscriptionExpired = false;
        if (typeof currentDoctorRxImage !== 'undefined') currentDoctorRxImage = '';
        if (typeof patients !== 'undefined') patients = [];
        if (typeof trashBin !== 'undefined') trashBin = [];
        sessionStorage.removeItem('target_doctor_uid');

        if (typeof renderDoctorHeaderAvatarImage === 'function') {
            renderDoctorHeaderAvatarImage('');
        }

        const appCont = document.getElementById('appContainer');
        const activScreen = document.getElementById('activationScreen');
        const authScreen = document.getElementById('authScreen');
        if (appCont) appCont.style.display = 'none';
        if (activScreen) activScreen.style.display = 'none';
        if (authScreen) authScreen.style.display = 'flex';

        renderFounderDeletedNoticeOnAuthScreen();
        _isForcedDeletionLogoutInProgress = false;
    };

    if (typeof auth !== 'undefined' && auth && typeof auth.signOut === 'function') {
        auth.signOut().then(cleanupAndShowAuth).catch(cleanupAndShowAuth);
    } else {
        cleanupAndShowAuth();
    }
}

function startAccountDeletionWatcher(uid, emailLower = '') {
    if (typeof _accountDeletionWatcherUnsubscribe === 'function') {
        try { _accountDeletionWatcherUnsubscribe(); } catch (e) {}
        _accountDeletionWatcherUnsubscribe = null;
    }

    if (!uid || typeof db === 'undefined' || !db || isCurrentUserFounder()) {
        return;
    }

    let hierarchyInitialized = false;
    let hierarchySawDoc = false;

    const unsubDeletedByUid = db.collection('deleted_accounts').doc(String(uid)).onSnapshot((snap) => {
        if (snap.exists) {
            const d = snap.data() || {};
            triggerForcedLogoutWithFounderNotice(d.message || DEFAULT_FOUNDER_DELETED_MESSAGE);
        }
    }, () => {});

    let unsubDeletedByEmail = null;
    if (emailLower) {
        unsubDeletedByEmail = db.collection('deleted_accounts').where('email', '==', emailLower).onSnapshot((querySnap) => {
            if (!querySnap.empty) {
                const firstDoc = querySnap.docs[0].data() || {};
                triggerForcedLogoutWithFounderNotice(firstDoc.message || DEFAULT_FOUNDER_DELETED_MESSAGE);
            }
        }, () => {});
    }

    const unsubNotifications = db.collection('users_data').doc(String(uid)).collection('notifications')
        .where('type', '==', 'account_deleted')
        .onSnapshot((querySnap) => {
            if (!querySnap.empty) {
                const nData = querySnap.docs[0].data() || {};
                triggerForcedLogoutWithFounderNotice(nData.message || DEFAULT_FOUNDER_DELETED_MESSAGE);
            }
        }, () => {});

    const unsubHierarchyDoc = db.collection('network_hierarchy').doc(String(uid)).onSnapshot((snap) => {
        if (snap.exists) {
            hierarchySawDoc = true;
            const d = snap.data() || {};
            if (d.deletedByFounder === true || d.isDeleted === true || d.accountStatus === 'deleted') {
                triggerForcedLogoutWithFounderNotice(d.deleteMessage || DEFAULT_FOUNDER_DELETED_MESSAGE);
            }
        } else if (hierarchyInitialized && hierarchySawDoc) {
            db.collection('deleted_accounts').doc(String(uid)).get().then((delSnap) => {
                const delMsg = delSnap.exists && delSnap.data() && delSnap.data().message
                    ? delSnap.data().message
                    : DEFAULT_FOUNDER_DELETED_MESSAGE;
                triggerForcedLogoutWithFounderNotice(delMsg);
            }).catch(() => {
                triggerForcedLogoutWithFounderNotice(DEFAULT_FOUNDER_DELETED_MESSAGE);
            });
        }
        hierarchyInitialized = true;
    }, () => {});

    _accountDeletionWatcherUnsubscribe = () => {
        try { unsubDeletedByUid(); } catch (e) {}
        try { if (unsubDeletedByEmail) unsubDeletedByEmail(); } catch (e) {}
        try { unsubNotifications(); } catch (e) {}
        try { unsubHierarchyDoc(); } catch (e) {}
    };
}

// ==========================================
// Account-Isolated RX Helpers (Image, Layout & Paper Size per ownerUid)
// ==========================================
function getActiveRxOwnerUid() {
    if (typeof sessionStorage !== 'undefined') {
        const targetUid = sessionStorage.getItem('target_doctor_uid');
        if (targetUid) return String(targetUid);
    }
    if (typeof currentUserId !== 'undefined' && currentUserId) {
        return String(currentUserId);
    }
    if (typeof auth !== 'undefined' && auth && auth.currentUser && auth.currentUser.uid) {
        return String(auth.currentUser.uid);
    }
    return 'guest';
}

function getRxDeviceSuffix() {
    const width = window.innerWidth;
    if (width <= 768) return 'mobile';
    if (width > 768 && width <= 1024) return 'tablet';
    return 'desktop';
}

function getRxImageStorageKey(uid = getActiveRxOwnerUid()) {
    return `doctor_rx_template_${uid}`;
}

function getRxLayoutStorageKey(uid = getActiveRxOwnerUid(), includeDevice = true) {
    return includeDevice
        ? `doctor_rx_layout_${uid}_${getRxDeviceSuffix()}`
        : `doctor_rx_layout_${uid}`;
}

function getRxPaperSizeStorageKey(uid = getActiveRxOwnerUid()) {
    return `clinic_rx_paper_size_${uid}`;
}

function clearSharedRxCacheOnAccountSwitch() {
    try {
        localStorage.removeItem('doctor_rx_template');
        localStorage.removeItem('clinic_rx_image');
        localStorage.removeItem('doctor_rx_layout');
        localStorage.removeItem('doctor_rx_layout_mobile');
        localStorage.removeItem('doctor_rx_layout_tablet');
        localStorage.removeItem('doctor_rx_layout_desktop');
        localStorage.removeItem('clinic_rx_paper_size');
    } catch (e) {
        console.warn('RX cache cleanup warning:', e);
    }
}

function loadRxTemplateForOwner(uid = getActiveRxOwnerUid()) {
    const savedImg = localStorage.getItem(getRxImageStorageKey(uid)) || '';
    if (typeof currentDoctorRxImage !== 'undefined') {
        currentDoctorRxImage = savedImg;
    }
    return savedImg;
}

function getRxLayoutForOwner(uid = getActiveRxOwnerUid()) {
    const deviceKey = getRxLayoutStorageKey(uid, true);
    const baseKey = getRxLayoutStorageKey(uid, false);
    const raw = localStorage.getItem(deviceKey) || localStorage.getItem(baseKey) || '{}';
    try {
        return JSON.parse(raw);
    } catch (e) {
        return {};
    }
}

function saveRxLayoutForOwner(uid = getActiveRxOwnerUid(), layoutData = {}) {
    const deviceKey = getRxLayoutStorageKey(uid, true);
    const baseKey = getRxLayoutStorageKey(uid, false);
    const serialized = JSON.stringify(layoutData || {});
    localStorage.setItem(deviceKey, serialized);
    localStorage.setItem(baseKey, serialized);
}

function applyCompactMedicalHistoryLayout() {
    const styleId = 'compact-med-history-style';
    let styleEl = document.getElementById(styleId);
    if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = styleId;
        document.head.appendChild(styleEl);
    }

    styleEl.textContent = `
        #medHistoryModal {
            padding: 10px !important;
            overflow-y: auto !important;
        }
        #medHistoryModal > div,
        #medHistoryModal .modal-content,
        #medHistoryModal .modal-box {
            width: 96% !important;
            max-width: 980px !important;
            max-height: 92vh !important;
            overflow-y: auto !important;
            padding: 14px 18px !important;
            border-radius: 14px !important;
            box-sizing: border-box !important;
        }
        #medHistoryModal h2,
        #medHistoryModal h3 {
            margin-top: 0 !important;
            margin-bottom: 10px !important;
            font-size: 1.05rem !important;
        }
        #medHistoryModal .mh-conditions-grid,
        #medHistoryModal .conditions-grid {
            display: grid !important;
            grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)) !important;
            gap: 6px 12px !important;
            margin-bottom: 10px !important;
            padding: 8px 10px !important;
            background: #f8fafc !important;
            border: 1px solid #e2e8f0 !important;
            border-radius: 10px !important;
        }
        #medHistoryModal .mh-fields-grid {
            display: grid !important;
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
            gap: 10px 14px !important;
            align-items: start !important;
        }
        @media (max-width: 768px) {
            #medHistoryModal .mh-fields-grid {
                grid-template-columns: 1fr !important;
            }
        }
        #medHistoryModal .mh-field-card {
            display: flex !important;
            flex-direction: column !important;
            gap: 4px !important;
            margin: 0 !important;
            padding: 6px 8px !important;
            background: #ffffff !important;
            border: 1px solid #e2e8f0 !important;
            border-radius: 9px !important;
            box-sizing: border-box !important;
        }
        #medHistoryModal .mh-field-card label,
        #medHistoryModal .mh-field-card .field-label,
        #medHistoryModal .mh-field-card .mh-label {
            font-size: 0.78rem !important;
            font-weight: 700 !important;
            color: #0f172a !important;
            margin: 0 !important;
            display: flex !important;
            align-items: center !important;
            gap: 5px !important;
        }
        #medHistoryModal .mh-field-card input[type="text"],
        #medHistoryModal .mh-field-card input[type="number"],
        #medHistoryModal .mh-field-card select,
        #medHistoryModal .mh-field-card textarea {
            width: 100% !important;
            min-height: 34px !important;
            height: auto !important;
            padding: 6px 9px !important;
            font-size: 0.82rem !important;
            line-height: 1.35 !important;
            border-radius: 7px !important;
            box-sizing: border-box !important;
            margin: 0 !important;
        }
        #medHistoryModal .mh-field-card textarea {
            min-height: 36px !important;
            max-height: 68px !important;
            resize: vertical !important;
        }
    `;

    const modal = document.getElementById('medHistoryModal');
    if (!modal) return;

    const innerBox = modal.querySelector('.modal-content, .modal-box') || modal.firstElementChild;
    if (!innerBox) return;

    const fieldIds = [
        'mh-prev-admission',
        'mh-past-surgery',
        'mh-family-history',
        'mh-drug-allergy',
        'mh-chronic-drugs',
        'mh-smoking',
        'mh-alcohol',
        'mh-notes'
    ];

    let grid = innerBox.querySelector('.mh-fields-grid');
    if (!grid) {
        grid = document.createElement('div');
        grid.className = 'mh-fields-grid';
    }

    const cardsToPlace = [];

    fieldIds.forEach(id => {
        const inputEl = document.getElementById(id);
        if (!inputEl) return;

        if (inputEl.tagName === 'TEXTAREA') {
            inputEl.rows = 1;
            inputEl.style.height = '36px';
        }

        let container = inputEl.closest('.field-box, .form-group, .input-group, .mh-field-card');

        let labelNode = null;
        if (!container) {
            let prev = inputEl.previousElementSibling;
            while (prev) {
                if (prev.tagName === 'LABEL' || prev.classList.contains('field-label') || prev.classList.contains('mh-label')) {
                    labelNode = prev;
                    break;
                }
                prev = prev.previousElementSibling;
            }
            if (!labelNode && inputEl.parentElement && inputEl.parentElement !== innerBox) {
                let parentPrev = inputEl.parentElement.previousElementSibling;
                if (parentPrev && (parentPrev.tagName === 'LABEL' || parentPrev.classList.contains('field-label') || parentPrev.textContent.trim().length > 0)) {
                    labelNode = parentPrev;
                }
            }

            container = document.createElement('div');
            container.className = 'mh-field-card';

            if (labelNode) {
                container.appendChild(labelNode);
            }
            const fieldParent = inputEl.parentElement;
            if (fieldParent && fieldParent !== innerBox && fieldParent.children.length === 1) {
                container.appendChild(fieldParent);
            } else {
                container.appendChild(inputEl);
            }
        } else {
            container.classList.add('mh-field-card');
        }

        if (!cardsToPlace.includes(container)) {
            cardsToPlace.push(container);
        }
    });

    if (cardsToPlace.length > 0) {
        if (!grid.parentNode) {
            cardsToPlace[0].parentNode.insertBefore(grid, cardsToPlace[0]);
        }
        cardsToPlace.forEach(card => {
            grid.appendChild(card);
        });
    }
}

// ==========================================
// Doctor Header Avatar Sync & Founder Upload
// ==========================================
function renderDoctorHeaderAvatarImage(imageSrc) {
    const headerIconEl = document.querySelector('.header .header-icon');
    if (!headerIconEl) return;

    if (imageSrc && typeof imageSrc === 'string' && imageSrc.trim() !== '') {
        headerIconEl.innerHTML = `
            <img src="${imageSrc}" alt="Doctor Profile"
                 style="width: 72px; height: 72px; border-radius: 50%; object-fit: cover;
                        border: 2.5px solid #99f6e4; box-shadow: 0 4px 12px rgba(0,0,0,0.3);
                        background: #0f172a; display: block; margin: 0 auto;">
        `;
    } else {
        headerIconEl.innerHTML = `<i class="fa-solid fa-user-doctor"></i>`;
    }
}

function compressAvatarForSubscriber(file, maxSize = 240, quality = 0.78) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                let width = img.width;
                let height = img.height;

                if (width > height) {
                    if (width > maxSize) {
                        height = Math.round((height * maxSize) / width);
                        width = maxSize;
                    }
                } else {
                    if (height > maxSize) {
                        width = Math.round((width * maxSize) / height);
                        height = maxSize;
                    }
                }

                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                resolve(canvas.toDataURL('image/jpeg', quality));
            };
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function subscribeToDoctorAvatarRealtime(ownerUid) {
    const cacheKey = 'clinic_doctor_avatar_' + (ownerUid || 'default');
    const cachedAvatar = localStorage.getItem(cacheKey) || localStorage.getItem('clinic_doctor_avatar') || '';
    if (cachedAvatar) {
        renderDoctorHeaderAvatarImage(cachedAvatar);
    }

    if (typeof _doctorHeaderAvatarUnsubscribe === 'function') {
        _doctorHeaderAvatarUnsubscribe();
        _doctorHeaderAvatarUnsubscribe = null;
    }

    if (!ownerUid || typeof db === 'undefined' || !db) return;

    const applyAvatarValue = (docData) => {
        if (!docData) return;
        const avatarVal = docData.doctorAvatarBase64 || docData.avatarUrl || '';
        if (avatarVal) {
            localStorage.setItem(cacheKey, avatarVal);
            localStorage.setItem('clinic_doctor_avatar', avatarVal);
            renderDoctorHeaderAvatarImage(avatarVal);
        } else {
            localStorage.removeItem(cacheKey);
            localStorage.removeItem('clinic_doctor_avatar');
            renderDoctorHeaderAvatarImage('');
        }
    };

    try {
        const unsubHierarchy = db.collection('network_hierarchy').doc(String(ownerUid)).onSnapshot((snap) => {
            if (snap.exists) {
                const d = snap.data() || {};
                if (d.doctorAvatarBase64 || d.avatarUrl) {
                    applyAvatarValue(d);
                }
            }
        }, () => {});

        const unsubUsersData = db.collection('users_data').doc(String(ownerUid)).onSnapshot((snap) => {
            if (snap.exists) {
                const d = snap.data() || {};
                if (d.doctorAvatarBase64 || d.avatarUrl) {
                    applyAvatarValue(d);
                }
            }
        }, () => {});

        _doctorHeaderAvatarUnsubscribe = () => {
            try { unsubHierarchy(); } catch (e) {}
            try { unsubUsersData(); } catch (e) {}
        };
    } catch (err) {
        console.warn('Avatar realtime subscription warning:', err);
    }
}

function promptFounderUploadAvatar(nodeUid, currentName, userEmail) {
    if (!isCurrentUserFounder()) {
        alert('⚠️ هذه الخاصية متاحة للمؤسس فقط.');
        return;
    }

    window.targetNodeUidForAvatar = nodeUid;
    window.targetNodeEmailForAvatar = userEmail || '';

    let modal = document.getElementById('founderUploadAvatarModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'founderUploadAvatarModal';
        modal.style.cssText = 'display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.55); z-index:99999; justify-content:center; align-items:center; direction:rtl; text-align:right;';
        modal.innerHTML = `
            <div style="background:#fff; padding:20px; border-radius:14px; width:92%; max-width:410px; box-shadow:0 8px 28px rgba(0,0,0,0.25); font-family:'El Messiri', sans-serif;">
                <h3 style="margin-top:0; color:#0f172a; font-size:1.1rem; margin-bottom:6px;">
                    <i class="fa-solid fa-image" style="color:#0d9488;"></i> تعيين صورة لحساب الدكتور
                </h3>
                <p id="avatarModalTargetInfo" style="font-size:0.8rem; color:#64748b; margin-bottom:12px;"></p>

                <div style="margin-bottom:12px; text-align:center;">
                    <img id="founderAvatarPreviewImg" src="" alt="Preview"
                         style="display:none; width:84px; height:84px; border-radius:50%; object-fit:cover; margin:0 auto 10px auto; border:2px solid #0d9488;">
                    <input type="file" id="founderAvatarFileInput" accept="image/*"
                           style="width:100%; padding:8px; border:1px dashed #0d9488; border-radius:8px; background:#f0fdfa; font-size:0.82rem; box-sizing:border-box;">
                </div>

                <div id="founderAvatarModalStatus" style="font-size:0.78rem; color:#334155; margin-bottom:12px; min-height:18px;"></div>

                <div style="display:flex; justify-content:flex-end; gap:8px;">
                    <button type="button" onclick="closeFounderUploadAvatarModal()" style="background:#e2e8f0; color:#334155; border:none; border-radius:8px; padding:8px 14px; font-weight:700; cursor:pointer;">إلغاء</button>
                    <button type="button" id="founderConfirmAvatarBtn" onclick="executeFounderSaveSubscriberAvatar()" style="background:#0d9488; color:#fff; border:none; border-radius:8px; padding:8px 16px; font-weight:700; cursor:pointer;">
                        <i class="fa-solid fa-cloud-arrow-up"></i> حفظ وإرسال للحساب
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const fileInput = document.getElementById('founderAvatarFileInput');
        if (fileInput) {
            fileInput.addEventListener('change', () => {
                const f = fileInput.files && fileInput.files[0];
                const preview = document.getElementById('founderAvatarPreviewImg');
                if (f && preview) {
                    const r = new FileReader();
                    r.onload = (ev) => {
                        preview.src = ev.target.result;
                        preview.style.display = 'block';
                    };
                    r.readAsDataURL(f);
                }
            });
        }
    }

    const infoEl = document.getElementById('avatarModalTargetInfo');
    if (infoEl) {
        infoEl.innerText = `الحساب: ${currentName || 'غير مسجل'} (${userEmail || ''})`;
    }

    const fileInput = document.getElementById('founderAvatarFileInput');
    if (fileInput) fileInput.value = '';

    const preview = document.getElementById('founderAvatarPreviewImg');
    if (preview) {
        preview.src = '';
        preview.style.display = 'none';
    }

    const statusEl = document.getElementById('founderAvatarModalStatus');
    if (statusEl) statusEl.innerText = '';

    modal.style.display = 'flex';
}

function closeFounderUploadAvatarModal() {
    const modal = document.getElementById('founderUploadAvatarModal');
    if (modal) modal.style.display = 'none';
    window.targetNodeUidForAvatar = null;
    window.targetNodeEmailForAvatar = null;
}

async function executeFounderSaveSubscriberAvatar() {
    if (!isCurrentUserFounder()) {
        alert('⚠️ هذه الخاصية متاحة للمؤسس فقط.');
        return;
    }

    const targetUid = window.targetNodeUidForAvatar;
    const fileInput = document.getElementById('founderAvatarFileInput');
    const file = fileInput && fileInput.files ? fileInput.files[0] : null;
    const statusEl = document.getElementById('founderAvatarModalStatus');
    const confirmBtn = document.getElementById('founderConfirmAvatarBtn');

    if (!targetUid) {
        alert('⚠️ لم يتم تحديد حساب المشترك.');
        return;
    }
    if (!file) {
        alert('⚠️ يرجى اختيار صورة أولاً.');
        return;
    }
    if (!navigator.onLine) {
        alert('⚠️ الاتصال بالإنترنت مطلوب لحفظ الصورة في حساب الدكتور.');
        return;
    }

    try {
        if (confirmBtn) confirmBtn.disabled = true;
        if (statusEl) statusEl.innerHTML = '⏳ جاري ضغط الصورة ورفعها إلى حساب الدكتور...';

        const compressedBase64 = await compressAvatarForSubscriber(file, 240, 0.78);
        const payload = {
            doctorAvatarBase64: compressedBase64,
            avatarUpdatedAt: new Date().toISOString()
        };

        await db.collection('network_hierarchy').doc(String(targetUid)).set(payload, { merge: true });
        await db.collection('users_data').doc(String(targetUid)).set(payload, { merge: true });

        const activeOwnerUid = sessionStorage.getItem('target_doctor_uid') || currentUserId;
        if (activeOwnerUid && String(activeOwnerUid) === String(targetUid)) {
            localStorage.setItem('clinic_doctor_avatar_' + targetUid, compressedBase64);
            localStorage.setItem('clinic_doctor_avatar', compressedBase64);
            renderDoctorHeaderAvatarImage(compressedBase64);
        }

        if (statusEl) {
            statusEl.innerHTML = '✅ تم حفظ الصورة وستظهر وتتحمل مباشرة في حساب الدكتور!';
        }

        setTimeout(() => {
            closeFounderUploadAvatarModal();
            openNetworkHierarchy();
        }, 600);
    } catch (err) {
        console.error('Error saving subscriber avatar:', err);
        if (statusEl) {
            statusEl.innerHTML = '❌ حدث خطأ أثناء رفع الصورة: ' + (err.message || '');
        } else {
            alert('خطأ أثناء حفظ الصورة: ' + (err.message || ''));
        }
    } finally {
        if (confirmBtn) confirmBtn.disabled = false;
    }
}

window.addEventListener('online', updateOnlineStatus);
window.addEventListener('offline', updateOnlineStatus);

function updateOnlineStatus() {
    const bar = document.getElementById('networkStatusBar');
    if (!bar) return;
    if (!navigator.onLine) {
        bar.classList.add('offline');
        bar.innerText = "⚠️ Offline Mode - Changes saved locally, will sync when online";
    } else {
        bar.classList.remove('offline');
        bar.style.display = 'none';
        syncLocalDataToCloud();
    }
}

function syncLocalDataToCloud() {
    if (!currentUserId || !navigator.onLine) return;
    const ownerUid = getActiveRxOwnerUid();
    if (!ownerUid || ownerUid === 'guest') return;

    patients.forEach(patient => {
        db.collection('users_data').doc(ownerUid).collection('patients').doc(String(patient.id)).set(patient)
            .catch(err => console.log("Sync error:", err));
    });

    const accountRxImage = localStorage.getItem(getRxImageStorageKey(ownerUid)) || '';
    const accountRxLayout = getRxLayoutForOwner(ownerUid);
    const accountPaperSize = localStorage.getItem(getRxPaperSizeStorageKey(ownerUid)) || 'a4';

    db.collection('users_data').doc(ownerUid).set({
        rxImage: accountRxImage,
        rxLayout: accountRxLayout,
        rxPaperSize: accountPaperSize,
        dictionary: medicalDict,
        trashBin: trashBin,
        secretaryAccount: secretaryAccount,
        specialtyConfig: specialtyConfig,
        updatedAt: new Date().toISOString()
    }, { merge: true }).catch(err => console.log("Settings sync error:", err));
}

let screenHistory = ['mainScreen'];

function navigateTo(screenId, title = null, sub = 'Cloud Secure Dashboard', saveState = true) {
    if (!isSubscriptionExpired) {
        autoSaveMedicalRecord();
    }
    hideAllScreensInner();

    const target = document.getElementById(screenId);
    if (target) target.style.display = 'block';

    if (screenId === 'addPatientScreen') {
        const fieldsToReset = ['pName', 'pAge', 'pGender', 'pCity', 'pMarital', 'pJob', 'pPhone'];
        fieldsToReset.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                if (el.tagName === 'SELECT') {
                    el.selectedIndex = 0;
                } else {
                    el.value = '';
                }
            }
        });
    }

    const customBrandName = localStorage.getItem('clinic_custom_brand_name') || "نظام عيادة ماستر";
    const headerTitleText = (screenId === 'mainScreen') ? customBrandName : (title || customBrandName);

    document.getElementById('headerTitle').innerText = headerTitleText;
    document.getElementById('headerSub').innerText = sub;

    const ownerUid = getActiveRxOwnerUid();
    const cachedAvatar = (ownerUid && ownerUid !== 'guest' && localStorage.getItem('clinic_doctor_avatar_' + ownerUid)) || localStorage.getItem('clinic_doctor_avatar') || '';
    if (cachedAvatar) {
        renderDoctorHeaderAvatarImage(cachedAvatar);
    }

    if (saveState) {
        sessionStorage.setItem('current_screen', screenId);
        sessionStorage.setItem('header_title', headerTitleText);
        sessionStorage.setItem('header_sub', sub);
        if (screenId !== 'medicalRecordScreen') {
            sessionStorage.removeItem('current_patient_id');
            currentPatientId = null;
        }
    }

    const topNavButtons = document.getElementById('topNavButtons');
    const backBtn = document.getElementById('backBtn');
    const mainMenuBtn = document.getElementById('mainMenuBtn');

    if (screenId === 'mainScreen') {
        if (topNavButtons) topNavButtons.style.display = 'none';
        if (backBtn) backBtn.style.display = 'none';
        if (mainMenuBtn) mainMenuBtn.style.display = 'none';
        screenHistory = ['mainScreen'];
    } else {
        if (topNavButtons) {
            topNavButtons.style.display = 'flex';
            topNavButtons.style.flexDirection = 'column';
            topNavButtons.style.gap = '6px';
            topNavButtons.style.position = 'absolute';
            topNavButtons.style.top = '15px';
            topNavButtons.style.left = '15px';
            topNavButtons.style.zIndex = '100';
        }
        if (backBtn) backBtn.style.display = 'flex';
        if (mainMenuBtn) mainMenuBtn.style.display = 'flex';

        if (screenHistory[screenHistory.length - 1] !== screenId) {
            screenHistory.push(screenId);
        }
    }
}

function goBackScreen() {
    if (!isSubscriptionExpired) {
        autoSaveMedicalRecord();
    }
    if (screenHistory.length > 1) {
        screenHistory.pop();
        const prevScreen = screenHistory[screenHistory.length - 1];

        hideAllScreensInner();
        document.getElementById(prevScreen).style.display = 'block';
        sessionStorage.setItem('current_screen', prevScreen);

        const customBrandName = localStorage.getItem('clinic_custom_brand_name') || "نظام عيادة ماستر";
        const topNavButtons = document.getElementById('topNavButtons');
        const backBtn = document.getElementById('backBtn');
        const mainMenuBtn = document.getElementById('mainMenuBtn');

        if (prevScreen === 'mainScreen') {
            if (topNavButtons) topNavButtons.style.display = 'none';
            if (backBtn) backBtn.style.display = 'none';
            if (mainMenuBtn) mainMenuBtn.style.display = 'none';

            document.getElementById('headerTitle').innerText = customBrandName;
            document.getElementById('headerSub').innerText = translations[currentLang].headerSub;
            sessionStorage.setItem('header_title', customBrandName);
            sessionStorage.setItem('header_sub', translations[currentLang].headerSub);
            sessionStorage.removeItem('current_patient_id');
            currentPatientId = null;
        } else {
            if (topNavButtons) topNavButtons.style.display = 'flex';
            if (backBtn) backBtn.style.display = 'flex';
            if (mainMenuBtn) mainMenuBtn.style.display = 'flex';

            if (prevScreen === 'archiveScreen') {
                document.getElementById('headerTitle').innerText = translations[currentLang].archive;
                document.getElementById('headerSub').innerText = 'Advanced search, filters & records';
                sessionStorage.removeItem('current_patient_id');
                currentPatientId = null;
            }
        }
    } else {
        showMainMenu();
    }
}

window.addEventListener('popstate', function (event) {
    event.preventDefault();
    if (document.getElementById('founderUploadAvatarModal') && document.getElementById('founderUploadAvatarModal').style.display === 'flex') {
        closeFounderUploadAvatarModal();
        return;
    }
    if (document.getElementById('medHistoryModal').style.display === 'flex') {
        closeMedHistoryModal();
        return;
    }
    if (document.getElementById('bmiCalculatorModal').style.display === 'flex') {
        closeBmiModal();
        return;
    }
    if (document.getElementById('rxModal').style.display === 'flex') {
        closeRxModal();
        return;
    }
    if (document.getElementById('medicalReportModal') && document.getElementById('medicalReportModal').style.display === 'flex') {
        closeMedicalReportModal();
        return;
    }
    if (document.getElementById('editPatientModal').style.display === 'flex') {
        closeEditPatientModal();
        return;
    }
    if (document.getElementById('supportModal') && document.getElementById('supportModal').style.display === 'flex') {
        closeSupportModal();
        return;
    }
    if (document.getElementById('bulkAddDictModal') && document.getElementById('bulkAddDictModal').style.display === 'flex') {
        closeBulkAddModal();
        return;
    }
    if (screenHistory.length > 1) {
        goBackScreen();
    } else {
        history.pushState(null, '', window.location.href);
    }
});

history.pushState(null, '', window.location.href);

function hideAllScreensInner() {
    document.getElementById('mainScreen').style.display = 'none';
    document.getElementById('addPatientScreen').style.display = 'none';
    document.getElementById('rxTemplateScreen').style.display = 'none';
    document.getElementById('specialtiesDashboardScreen').style.display = 'none';
    document.getElementById('archiveScreen').style.display = 'none';
    document.getElementById('trashScreen').style.display = 'none';
    document.getElementById('medicalRecordScreen').style.display = 'none';
    document.getElementById('dictScreen').style.display = 'none';
    document.getElementById('networkScreen').style.display = 'none';
    document.getElementById('analyticsScreen').style.display = 'none';
    document.getElementById('settingsScreen').style.display = 'none';
    document.getElementById('backupScreen').style.display = 'none';
    document.getElementById('permissionsScreen').style.display = 'none';
}

function applyLanguage() {
    localStorage.setItem('clinic_lang', currentLang);
}

function applyDarkModeState() {
    if (isDarkMode) {
        document.body.classList.add('dark-mode');
    } else {
        document.body.classList.remove('dark-mode');
    }
}

function toggleLanguage() {
    currentLang = currentLang === 'ar' ? 'en' : 'ar';
    applyLanguage();
    location.reload();
}

function toggleDarkMode() {
    isDarkMode = !isDarkMode;
    localStorage.setItem('clinic_dark_mode', isDarkMode);
    applyDarkModeState();
}

window.addEventListener("DOMContentLoaded", () => {
    const pDateEl = document.getElementById('pDate');
    if (pDateEl) pDateEl.value = getTodayFormatted();
    applyLanguage();
    applyDarkModeState();
    applyCompactMedicalHistoryLayout();
    renderFounderDeletedNoticeOnAuthScreen();

    const cachedAnyAvatar = localStorage.getItem('clinic_doctor_avatar');
    if (cachedAnyAvatar) {
        renderDoctorHeaderAvatarImage(cachedAnyAvatar);
    }

    if (!navigator.onLine) {
        const bar = document.getElementById('networkStatusBar');
        if (bar) {
            bar.classList.add('offline');
            bar.style.display = 'block';
        }
    }

    auth.onAuthStateChanged(async user => {
        const activScreen = document.getElementById('activationScreen');
        const appCont = document.getElementById('appContainer');
        const authScreen = document.getElementById('authScreen');

        if (user) {
            const userEmailLower = user.email ? user.email.toLowerCase() : '';
            const founderMail = (typeof FOUNDER_EMAIL !== 'undefined') ? FOUNDER_EMAIL.toLowerCase() : "admin@clinic.com";
            const isFounderUser = userEmailLower === founderMail || userEmailLower === "qqasim714@gmail.com";

            if (!isFounderUser && typeof db !== 'undefined' && db) {
                try {
                    const delByUid = await db.collection('deleted_accounts').doc(user.uid).get();
                    if (delByUid.exists) {
                        const dMsg = (delByUid.data() && delByUid.data().message) || DEFAULT_FOUNDER_DELETED_MESSAGE;
                        triggerForcedLogoutWithFounderNotice(dMsg);
                        return;
                    }
                    if (userEmailLower) {
                        const delByEmail = await db.collection('deleted_accounts').where('email', '==', userEmailLower).get();
                        if (!delByEmail.empty) {
                            const dMsg = (delByEmail.docs[0].data() && delByEmail.docs[0].data().message) || DEFAULT_FOUNDER_DELETED_MESSAGE;
                            triggerForcedLogoutWithFounderNotice(dMsg);
                            return;
                        }
                    }
                } catch (delCheckErr) {
                    console.warn('Deleted account pre-check warning:', delCheckErr);
                }
            }

            clearSharedRxCacheOnAccountSwitch();
            currentUserId = user.uid;
            let dataOwnerUid = user.uid;
            isUserSecretary = false;

            try {
                const phoneOnly = userEmailLower.replace('@clinic.com', '');

                let secQuery = await db.collection('network_hierarchy').where('secretaryEmail', '==', userEmailLower).get();
                if (secQuery.empty) {
                    secQuery = await db.collection('network_hierarchy').where('phone', '==', phoneOnly).get();
                }

                if (!secQuery.empty) {
                    const doctorDoc = secQuery.docs[0];
                    const docData = doctorDoc.data();
                    if (docData.doctorUid) {
                        dataOwnerUid = docData.doctorUid;
                    } else {
                        dataOwnerUid = doctorDoc.id;
                    }
                    sessionStorage.setItem('target_doctor_uid', dataOwnerUid);
                    isUserSecretary = true;
                } else {
                    const directDoc = await db.collection('network_hierarchy').doc(user.uid).get();
                    if (directDoc.exists && directDoc.data().doctorUid) {
                        dataOwnerUid = directDoc.data().doctorUid;
                        sessionStorage.setItem('target_doctor_uid', dataOwnerUid);
                        isUserSecretary = true;
                    } else {
                        sessionStorage.setItem('target_doctor_uid', user.uid);
                    }
                }
            } catch (e) {
                console.log("Secretary query error:", e);
                sessionStorage.setItem('target_doctor_uid', user.uid);
            }

            if (!isFounderUser) {
                startAccountDeletionWatcher(user.uid, userEmailLower);
            }

            currentDoctorRxImage = loadRxTemplateForOwner(dataOwnerUid);
            subscribeToDoctorAvatarRealtime(dataOwnerUid);
            await loadDoctorBranding(dataOwnerUid);

            trashBin = JSON.parse(localStorage.getItem('clinic_trash_' + dataOwnerUid)) || [];

            if (patientsListenerUnsubscribe) {
                patientsListenerUnsubscribe();
            }

            db.collection('users_data').doc(dataOwnerUid).get().then(doc => {
                if (doc.exists) {
                    const data = doc.data();
                    if (data.doctorAvatarBase64 || data.avatarUrl) {
                        const av = data.doctorAvatarBase64 || data.avatarUrl;
                        localStorage.setItem('clinic_doctor_avatar_' + dataOwnerUid, av);
                        localStorage.setItem('clinic_doctor_avatar', av);
                        renderDoctorHeaderAvatarImage(av);
                    }
                    if (data.rxImage) {
                        currentDoctorRxImage = data.rxImage;
                        localStorage.setItem(getRxImageStorageKey(dataOwnerUid), data.rxImage);
                    } else {
                        currentDoctorRxImage = '';
                        localStorage.removeItem(getRxImageStorageKey(dataOwnerUid));
                    }
                    if (data.rxLayout) {
                        saveRxLayoutForOwner(dataOwnerUid, data.rxLayout);
                    }
                    if (data.rxPaperSize) {
                        localStorage.setItem(getRxPaperSizeStorageKey(dataOwnerUid), data.rxPaperSize);
                    }
                    if (data.dictionary) {
                        medicalDict = data.dictionary;
                        if (!medicalDict.mh_history) medicalDict.mh_history = ["Appendectomy", "Cholecystectomy", "Penicillin Allergy"];
                        if (!medicalDict.chief_complaint) medicalDict.chief_complaint = ["Cough and fever", "Severe headache", "Chest pain"];
                        if (!medicalDict.history_present) medicalDict.history_present = ["Started 3 days ago, progressive"];
                        if (!medicalDict.review_systems) medicalDict.review_systems = ["No fever, no shortness of breath"];
                        if (!medicalDict.medical_report_title) medicalDict.medical_report_title = ["تقرير طبي", "إجازة مرضية", "معاينة طبية"];
                        if (!medicalDict.medical_report_to) medicalDict.medical_report_to = ["إلى مستشفى الحكيم التعليمي", "إلى اللجان الطبية", "إلى من يهمه الأمر"];
                        if (!medicalDict.medical_report_details) medicalDict.medical_report_details = ["حالة المريض مستقرة وتحت العلاج اللازم", "يعاني المريض من التهاب المفاصل وتحتاج حالته للراحة"];
                        localStorage.setItem('clinic_dict', JSON.stringify(medicalDict));
                    }
                    if (data.trashBin) {
                        trashBin = data.trashBin;
                        localStorage.setItem('clinic_trash_' + dataOwnerUid, JSON.stringify(trashBin));
                    }
                    if (data.secretaryAccount) {
                        secretaryAccount = data.secretaryAccount;
                        localStorage.setItem('clinic_sec_account', JSON.stringify(secretaryAccount));
                    }
                    if (data.specialtyConfig) {
                        specialtyConfig = data.specialtyConfig;
                        localStorage.setItem('clinic_specialty_config', JSON.stringify(specialtyConfig));
                    }
                }
            }).catch(err => console.log(err));

            patientsListenerUnsubscribe = db.collection('users_data').doc(dataOwnerUid).collection('patients')
                .onSnapshot(snapshot => {
                    let cloudPatients = [];
                    snapshot.forEach(doc => {
                        cloudPatients.push(doc.data());
                    });
                    patients = cloudPatients;

                    if (document.getElementById('archiveScreen').style.display === 'block') {
                        filterPatients();
                    } else if (document.getElementById('medicalRecordScreen').style.display === 'block' && currentPatientId) {
                        const pat = patients.find(p => Number(p.id) === Number(currentPatientId));
                        if (pat) {
                            if (document.activeElement && (document.activeElement.tagName === 'TEXTAREA' || document.activeElement.tagName === 'INPUT')) return;
                            renderVisits(pat.visits || [], false);
                        } else {
                            showMainMenu();
                        }
                    }
                }, err => console.log("Real-time listener error:", err));

            if (isFounderUser) {
                setupFounderInterfaceAfterAuth();
            } else {
                checkUserSubscriptionStatus(user.uid, isUserSecretary);
            }
            updateFounderStorageVisibility();
        } else {
            if (patientsListenerUnsubscribe) patientsListenerUnsubscribe();
            if (typeof _doctorHeaderAvatarUnsubscribe === 'function') {
                _doctorHeaderAvatarUnsubscribe();
                _doctorHeaderAvatarUnsubscribe = null;
            }
            if (typeof _accountDeletionWatcherUnsubscribe === 'function') {
                _accountDeletionWatcherUnsubscribe();
                _accountDeletionWatcherUnsubscribe = null;
            }
            clearSharedRxCacheOnAccountSwitch();
            currentDoctorRxImage = '';
            renderDoctorHeaderAvatarImage('');
            currentUserId = null;
            isUserSecretary = false;
            isSubscriptionExpired = false;
            sessionStorage.removeItem('target_doctor_uid');
            if (activScreen) activScreen.style.display = 'none';
            if (appCont) appCont.style.display = 'none';
            if (authScreen) authScreen.style.display = 'flex';
            renderFounderDeletedNoticeOnAuthScreen();
            updateFounderStorageVisibility();
        }
    });

    initDraggableElements();
    loadSavedRxLayout();
});

async function loadDoctorBranding(ownerUid) {
    try {
        const docRef = await db.collection('network_hierarchy').doc(ownerUid).get();
        if (docRef.exists) {
            const data = docRef.data();
            const customName = data.doctorName || "نظام عيادة ماستر";
            localStorage.setItem('clinic_custom_brand_name', customName);
            const titleEl = document.getElementById('headerTitle');
            if (titleEl && sessionStorage.getItem('current_screen') === 'mainScreen') {
                titleEl.innerText = customName;
            }
            const avatarVal = data.doctorAvatarBase64 || data.avatarUrl || '';
            if (avatarVal) {
                localStorage.setItem('clinic_doctor_avatar_' + ownerUid, avatarVal);
                localStorage.setItem('clinic_doctor_avatar', avatarVal);
                renderDoctorHeaderAvatarImage(avatarVal);
            }
        }
    } catch (e) {
        console.log("Branding load error:", e);
    }
}

async function checkUserSubscriptionStatus(uid, isSecretary = false) {
    let expiryDateStr = localStorage.getItem('sub_expiry_' + uid);

    if (navigator.onLine) {
        try {
            const docRef = await db.collection('network_hierarchy').doc(uid).get();
            if (docRef.exists) {
                const data = docRef.data();
                if (data.expiryDate) {
                    expiryDateStr = data.expiryDate;
                    localStorage.setItem('sub_expiry_' + uid, expiryDateStr);
                }
            }
        } catch (e) {
            console.log(e);
        }
    }

    if (isSecretary) {
        setupClientInterfaceAfterAuth(null, true);
        return;
    }

    if (expiryDateStr && new Date().getTime() < new Date(expiryDateStr).getTime()) {
        isSubscriptionExpired = false;
        setupClientInterfaceAfterAuth(expiryDateStr, false);
    } else {
        isSubscriptionExpired = true;
        setupReadOnlyModeAfterExpiration(expiryDateStr);
    }
}

function setupReadOnlyModeAfterExpiration(expiryDateIso) {
    document.getElementById('authScreen').style.display = 'none';
    if (document.getElementById('activationScreen')) {
        document.getElementById('activationScreen').style.display = 'none';
    }
    document.getElementById('appContainer').style.display = 'flex';
    document.getElementById('founderControlPanel').style.display = 'none';
    document.getElementById('networkMenuCard').style.display = 'none';
    document.getElementById('cardPermissions').style.display = 'none';
    showAllCardsForDoctor();

    const cardNewPat = document.getElementById('cardNewPatient');
    cardNewPat.classList.add('disabled-card');
    cardNewPat.onclick = function () {
        alert('⚠️ انتهت صلاحية الاشتراك. يرجى التواصل مع إدارة النظام (المؤسس) لتجديد الاشتراك وتفعيله فوراً.');
        openSupportModal();
    };

    const banner = document.getElementById('subStatusBanner');
    const titleEl = document.getElementById('subBannerTitle');
    const textEl = document.getElementById('subBannerText');
    banner.style.display = 'flex';
    banner.className = 'sub-status-banner expired';
    titleEl.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> انتهت صلاحية الاشتراك - وضع القراءة فقط';
    textEl.innerText = 'انتهى اشتراكك. يمكنك تصفح الأرشيف وقراءة الملفات والتقارير أو التواصل مع المؤسس لتجديد الاشتراك.';

    restorePreviousScreenState();
}

function setupFounderInterfaceAfterAuth() {
    isSubscriptionExpired = false;
    document.getElementById('authScreen').style.display = 'none';
    if (document.getElementById('activationScreen')) {
        document.getElementById('activationScreen').style.display = 'none';
    }
    document.getElementById('appContainer').style.display = 'flex';
    document.getElementById('founderControlPanel').style.display = 'block';
    document.getElementById('networkMenuCard').style.display = 'flex';
    document.getElementById('cardPermissions').style.display = 'flex';
    document.getElementById('subStatusBanner').style.display = 'none';
    isUserSecretary = false;

    const cardNewPat = document.getElementById('cardNewPatient');
    cardNewPat.classList.remove('disabled-card');
    cardNewPat.onclick = function () {
        navigateTo('addPatientScreen', translations[currentLang].newPatient, translations[currentLang].newPatientSub);
    };

    restorePreviousScreenState();
    checkMandatoryMonthlyBackup();
    updateFounderStorageVisibility();
}

function setupClientInterfaceAfterAuth(expiryDateIso, isSecretary = false) {
    isSubscriptionExpired = false;
    document.getElementById('authScreen').style.display = 'none';
    if (document.getElementById('activationScreen')) {
        document.getElementById('activationScreen').style.display = 'none';
    }
    document.getElementById('appContainer').style.display = 'flex';
    document.getElementById('founderControlPanel').style.display = 'none';
    document.getElementById('networkMenuCard').style.display = 'none';

    const cardNewPat = document.getElementById('cardNewPatient');
    cardNewPat.classList.remove('disabled-card');
    cardNewPat.onclick = function () {
        navigateTo('addPatientScreen', translations[currentLang].newPatient, translations[currentLang].newPatientSub);
    };

    if (isSecretary) {
        isUserSecretary = true;
        document.getElementById('cardPermissions').style.display = 'none';
        document.getElementById('cardRxTemplate').style.display = 'none';
        document.getElementById('cardSpecialtiesDashboard').style.display = 'none';
        document.getElementById('cardDict').style.display = 'none';
        document.getElementById('cardAnalytics').style.display = 'none';
        document.getElementById('cardBackup').style.display = 'none';
        document.getElementById('cardTrash').style.display = 'none';
        document.getElementById('cardSettings').style.display = 'none';
        document.getElementById('subStatusBanner').style.display = 'none';
    } else {
        isUserSecretary = false;
        document.getElementById('cardPermissions').style.display = 'flex';
        showAllCardsForDoctor();
    }

    if (expiryDateIso && !isSecretary) {
        const now = new Date().getTime();
        const expiryTime = new Date(expiryDateIso).getTime();
        const diffTime = expiryTime - now;
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        const banner = document.getElementById('subStatusBanner');
        const titleEl = document.getElementById('subBannerTitle');
        const textEl = document.getElementById('subBannerText');
        banner.style.display = 'flex';
        titleEl.innerHTML = '<i class="fa-solid fa-circle-check"></i> حالة الاشتراك';
        textEl.innerText = 'لديك ' + diffDays + ' يوم(اً) متبقياً في اشتراكك الحالي.';
    }

    restorePreviousScreenState();
    if (!isSecretary) {
        checkMandatoryMonthlyBackup();
    }
    updateFounderStorageVisibility();
}

function checkMandatoryMonthlyBackup() {
    const today = new Date();
    const dayOfMonth = today.getDate();
    const todayDateStr = getTodayFormatted();
    const lastMandatoryBackupDate = localStorage.getItem('last_mandatory_backup_date');

    if (dayOfMonth === 1 && lastMandatoryBackupDate !== todayDateStr) {
        const modal = document.getElementById('mandatoryBackupModal');
        if (modal) modal.style.display = 'flex';
    }
}

function executeMandatoryBackup() {
    exportJsonBackup();
    const todayDateStr = getTodayFormatted();
    localStorage.setItem('last_mandatory_backup_date', todayDateStr);
    const modal = document.getElementById('mandatoryBackupModal');
    if (modal) modal.style.display = 'none';
    alert('تم حفظ النسخة الاحتياطية بنجاح!');
}

function openSupportModal() {
    const whatsappPhone = "9647739114548";
    const telegramUsername = "AAAAMQ";
    const customMessage = encodeURIComponent("السلام عليكم ورحمة الله مصطفى قيس هل يمكن التواصل معك بخصوص تطبيق عيادتي");

    let existingModal = document.getElementById('supportCustomModal');
    if (existingModal) existingModal.remove();

    const modalDiv = document.createElement('div');
    modalDiv.id = 'supportCustomModal';
    modalDiv.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.6); display:flex; align-items:center; justify-content:center; z-index:99995;";
    modalDiv.innerHTML = `
        <div style="background:#ffffff; padding:20px; border-radius:16px; width:90%; max-width:350px; text-align:center; box-shadow:0 10px 25px rgba(0,0,0,0.2); font-family:'El Messiri', sans-serif;">
            <div style="font-size:1.2rem; font-weight:800; color:#0f172a; margin-bottom:8px;"><i class="fa-solid fa-headset" style="color:#0284c7;"></i> الدعم الفني لنظام العيادة</div>
            <p style="font-size:0.82rem; color:#64748b; margin-bottom:16px;">اختر وسيلة التواصل المفضلة لديك:</p>
            <a href="https://wa.me/${whatsappPhone}?text=${customMessage}" target="_blank" style="display:flex; align-items:center; justify-content:center; gap:8px; background:#25d366; color:white; padding:10px; border-radius:10px; text-decoration:none; font-weight:700; margin-bottom:10px; font-size:0.9rem;">
                <i class="fa-brands fa-whatsapp" style="font-size:1.2rem;"></i> مراسلة عبر الواتساب
            </a>
            <a href="https://t.me/${telegramUsername}?text=${customMessage}" target="_blank" style="display:flex; align-items:center; justify-content:center; gap:8px; background:#229ed9; color:white; padding:10px; border-radius:10px; text-decoration:none; font-weight:700; margin-bottom:14px; font-size:0.9rem;">
                <i class="fa-brands fa-telegram" style="font-size:1.2rem;"></i> مراسلة عبر التليجرام
            </a>
            <button onclick="document.getElementById('supportCustomModal').remove()" style="background:#64748b; color:white; border:none; border-radius:8px; padding:6px 16px; font-size:0.8rem; cursor:pointer; font-weight:700;">إغلاق</button>
        </div>
    `;
    document.body.appendChild(modalDiv);
}

function closeSupportModal() {
    const modal = document.getElementById('supportCustomModal');
    if (modal) modal.remove();
}

function restorePreviousScreenState() {
    const savedScreen = sessionStorage.getItem('current_screen');
    const customBrandName = localStorage.getItem('clinic_custom_brand_name') || "نظام عيادة ماستر";
    const savedTitle = sessionStorage.getItem('header_title') || customBrandName;
    const savedSub = sessionStorage.getItem('header_sub') || translations[currentLang].headerSub;
    const savedPatientId = sessionStorage.getItem('current_patient_id');

    if (savedScreen && savedScreen !== 'mainScreen' && document.getElementById(savedScreen)) {
        if (isUserSecretary && ['rxTemplateScreen', 'specialtiesDashboardScreen', 'dictScreen', 'analyticsScreen', 'backupScreen', 'trashScreen', 'settingsScreen', 'permissionsScreen'].includes(savedScreen)) {
            navigateTo('mainScreen', customBrandName, translations[currentLang].headerSub, false);
            return;
        }
        if (savedScreen === 'medicalRecordScreen' && savedPatientId) {
            openMedicalRecord(Number(savedPatientId), false);
        } else {
            navigateTo(savedScreen, savedTitle, savedSub, false);
        }
    } else {
        navigateTo('mainScreen', customBrandName, translations[currentLang].headerSub, false);
    }
}

function savePatientToCloudAndLocal(patientObj) {
    if (!currentUserId || isSubscriptionExpired) return;
    const ownerUid = getActiveRxOwnerUid();
    if (!ownerUid || ownerUid === 'guest') return;

    const idx = patients.findIndex(p => Number(p.id) === Number(patientObj.id));
    if (idx !== -1) {
        patients[idx] = patientObj;
    } else {
        patients.unshift(patientObj);
    }

    if (navigator.onLine) {
        db.collection('users_data').doc(ownerUid).collection('patients').doc(String(patientObj.id)).set(patientObj)
            .catch(err => console.log("Cloud save error:", err));
    }
}

function deletePatientFromCloudAndLocal(patientId) {
    if (!currentUserId || isSubscriptionExpired) return;
    const ownerUid = getActiveRxOwnerUid();
    if (!ownerUid || ownerUid === 'guest') return;

    if (navigator.onLine) {
        db.collection('users_data').doc(ownerUid).collection('patients').doc(String(patientId)).delete()
            .catch(err => console.log("Cloud delete error:", err));
    }
}

function saveTrashToCloudAndLocal() {
    if (!currentUserId || isSubscriptionExpired) return;
    const ownerUid = getActiveRxOwnerUid();
    if (!ownerUid || ownerUid === 'guest') return;

    localStorage.setItem('clinic_trash_' + ownerUid, JSON.stringify(trashBin));

    if (navigator.onLine) {
        db.collection('users_data').doc(ownerUid).set({
            trashBin: trashBin,
            updatedAt: new Date().toISOString()
        }, { merge: true }).catch(err => console.log("Trash sync error:", err));
    }
}

function saveSettingsToCloudAndLocal() {
    if (!currentUserId || isSubscriptionExpired) return;
    const ownerUid = getActiveRxOwnerUid();
    if (!ownerUid || ownerUid === 'guest') return;

    const accountRxImage = localStorage.getItem(getRxImageStorageKey(ownerUid)) || currentDoctorRxImage || '';
    const accountRxLayout = getRxLayoutForOwner(ownerUid);
    const accountPaperSize = localStorage.getItem(getRxPaperSizeStorageKey(ownerUid)) || 'a4';

    localStorage.setItem('clinic_dict', JSON.stringify(medicalDict));
    localStorage.setItem('clinic_sec_account', JSON.stringify(secretaryAccount));
    localStorage.setItem('clinic_specialty_config', JSON.stringify(specialtyConfig));

    if (navigator.onLine) {
        db.collection('users_data').doc(ownerUid).set({
            rxImage: accountRxImage,
            rxLayout: accountRxLayout,
            rxPaperSize: accountPaperSize,
            dictionary: medicalDict,
            secretaryAccount: secretaryAccount,
            specialtyConfig: specialtyConfig,
            updatedAt: new Date().toISOString()
        }, { merge: true }).catch(err => console.log("Settings save error:", err));
    }
}

function getTodayFormatted() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function toggleAuthMode() {
    isRegisterMode = !isRegisterMode;
    document.getElementById('registerPhoneBox').style.display = isRegisterMode ? 'block' : 'none';
}

function togglePasswordVisibility() {
    const passInput = document.getElementById('authPassword');
    const toggleBtn = document.getElementById('togglePasswordBtn');
    if (passInput.type === 'password') {
        passInput.type = 'text';
        toggleBtn.classList.remove('fa-eye');
        toggleBtn.classList.add('fa-eye-slash');
    } else {
        passInput.type = 'password';
        toggleBtn.classList.remove('fa-eye-slash');
        toggleBtn.classList.add('fa-eye');
    }
}

async function handleAuthSubmit() {
    const identifier = document.getElementById('authEmail').value.trim();
    const pass = document.getElementById('authPassword').value;
    const founderMail = (typeof FOUNDER_EMAIL !== 'undefined') ? FOUNDER_EMAIL.toLowerCase() : "admin@clinic.com";

    if (!identifier || !pass) {
        alert('الرجاء إدخال رقم الموبايل (أو البريد) وكلمة المرور.');
        return;
    }

    let finalEmail = identifier;
    if (!identifier.includes('@')) {
        finalEmail = identifier + '@clinic.com';
    }

    if (isRegisterMode) {
        const phone = document.getElementById('regPhoneInput') ? document.getElementById('regPhoneInput').value.trim() : identifier;
        auth.createUserWithEmailAndPassword(finalEmail, pass)
            .then(async res => {
                clearSharedRxCacheOnAccountSwitch();
                currentDoctorRxImage = '';
                pendingUserPass = pass;
                currentUserId = res.user.uid;
                sessionStorage.setItem('target_doctor_uid', currentUserId);

                try {
                    await db.collection('deleted_accounts').doc(currentUserId).delete().catch(() => {});

                    let initialExpiry = new Date();
                    initialExpiry.setDate(initialExpiry.getDate() + 14);

                    await db.collection('network_hierarchy').doc(currentUserId).set({
                        email: finalEmail.toLowerCase(),
                        phone: phone || identifier,
                        password: pass,
                        role: finalEmail.toLowerCase() === founderMail ? 'Founder' : 'Client Node',
                        isActivated: true,
                        deletedByFounder: false,
                        expiryDate: initialExpiry.toISOString(),
                        doctorName: "نظام عيادة ماستر",
                        createdAt: new Date().toISOString()
                    }, { merge: true });
                } catch (err) {
                    console.log("Error:", err);
                }

                if (finalEmail.toLowerCase() === founderMail || finalEmail.toLowerCase() === "qqasim714@gmail.com") {
                    const expiryDate = new Date();
                    expiryDate.setFullYear(expiryDate.getFullYear() + 10);
                    localStorage.setItem('sub_expiry_' + res.user.uid, expiryDate.toISOString());
                    setupFounderInterfaceAfterAuth();
                } else {
                    startAccountDeletionWatcher(res.user.uid, finalEmail.toLowerCase());
                    let defaultExp = new Date();
                    defaultExp.setDate(defaultExp.getDate() + 14);
                    localStorage.setItem('sub_expiry_' + res.user.uid, defaultExp.toISOString());
                    setupClientInterfaceAfterAuth(defaultExp.toISOString(), false);
                }
            })
            .catch(err => alert('خطأ في التسجيل: ' + err.message));
    } else {
        let loginEmail = finalEmail;
        if (!identifier.includes('@')) {
            try {
                const querySnap = await db.collection('network_hierarchy').where('phone', '==', identifier).get();
                if (!querySnap.empty) {
                    loginEmail = querySnap.docs[0].data().email;
                }
            } catch (err) {
                console.log(err);
            }
        }

        const loginEmailLower = String(loginEmail).toLowerCase();
        const isFounderLogin = loginEmailLower === founderMail || loginEmailLower === "qqasim714@gmail.com";

        if (!isFounderLogin && typeof db !== 'undefined' && db) {
            try {
                const delByEmail = await db.collection('deleted_accounts').where('email', '==', loginEmailLower).get();
                if (!delByEmail.empty) {
                    const dMsg = (delByEmail.docs[0].data() && delByEmail.docs[0].data().message) || DEFAULT_FOUNDER_DELETED_MESSAGE;
                    try {
                        sessionStorage.setItem(FOUNDER_DELETED_NOTICE_STORAGE_KEY, dMsg);
                        localStorage.setItem(FOUNDER_DELETED_NOTICE_STORAGE_KEY, dMsg);
                    } catch (e) {}
                    renderFounderDeletedNoticeOnAuthScreen();
                    return;
                }
            } catch (preDelErr) {
                console.warn('Pre-login deleted check warning:', preDelErr);
            }
        }

        auth.signInWithEmailAndPassword(loginEmail, pass)
            .then(async res => {
                if (!isFounderLogin && typeof db !== 'undefined' && db) {
                    try {
                        const delSnap = await db.collection('deleted_accounts').doc(res.user.uid).get();
                        if (delSnap.exists) {
                            const dMsg = (delSnap.data() && delSnap.data().message) || DEFAULT_FOUNDER_DELETED_MESSAGE;
                            triggerForcedLogoutWithFounderNotice(dMsg);
                            return;
                        }
                    } catch (e) {}
                }

                clearSharedRxCacheOnAccountSwitch();
                currentDoctorRxImage = '';
                currentUserId = res.user.uid;
                let dataOwnerUid = res.user.uid;
                let isSec = false;

                try {
                    const secQuery = await db.collection('network_hierarchy').where('secretaryEmail', '==', loginEmailLower).get();
                    if (!secQuery.empty) {
                        const doctorDoc = secQuery.docs[0];
                        dataOwnerUid = doctorDoc.id;
                        sessionStorage.setItem('target_doctor_uid', dataOwnerUid);
                        isSec = true;
                    } else {
                        const directDoc = await db.collection('network_hierarchy').doc(res.user.uid).get();
                        if (directDoc.exists && directDoc.data().doctorUid) {
                            dataOwnerUid = directDoc.data().doctorUid;
                            sessionStorage.setItem('target_doctor_uid', dataOwnerUid);
                            isSec = true;
                        } else {
                            sessionStorage.setItem('target_doctor_uid', res.user.uid);
                        }
                    }
                } catch (e) {
                    console.log("Auth Hierarchy check warning:", e);
                    sessionStorage.setItem('target_doctor_uid', res.user.uid);
                }

                if (!isFounderLogin) {
                    startAccountDeletionWatcher(res.user.uid, loginEmailLower);
                }

                currentDoctorRxImage = loadRxTemplateForOwner(dataOwnerUid);
                subscribeToDoctorAvatarRealtime(dataOwnerUid);
                await loadDoctorBranding(dataOwnerUid);

                document.getElementById('authScreen').style.display = 'none';
                if (document.getElementById('activationScreen')) {
                    document.getElementById('activationScreen').style.display = 'none';
                }
                document.getElementById('appContainer').style.display = 'flex';

                if (isSec) {
                    document.getElementById('cardPermissions').style.display = 'none';
                    document.getElementById('subStatusBanner').style.display = 'none';
                    isUserSecretary = true;
                    applySecretaryUIVisibility();
                    restorePreviousScreenState();
                } else if (isFounderLogin) {
                    setupFounderInterfaceAfterAuth();
                } else {
                    checkUserSubscriptionStatus(res.user.uid, false);
                }
            })
            .catch(err => {
                console.error("Login error details:", err);
                alert('خطأ في تسجيل الدخول: تأكد من صحة رقم الموبايل وكلمة المرور أو اتصال الإنترنت.');
            });
    }
}
window.handleAuthSubmit = handleAuthSubmit;

function showAllCardsForDoctor() {
    document.getElementById('cardNewPatient').style.display = 'flex';
    document.getElementById('cardArchive').style.display = 'flex';
    document.getElementById('cardRxTemplate').style.display = 'flex';
    document.getElementById('cardSpecialtiesDashboard').style.display = 'flex';
    document.getElementById('cardDict').style.display = 'flex';
    document.getElementById('cardAnalytics').style.display = 'flex';
    document.getElementById('cardBackup').style.display = 'flex';
    document.getElementById('cardTrash').style.display = 'flex';
    document.getElementById('cardSettings').style.display = 'flex';
    document.getElementById('cardPermissions').style.display = 'flex';
}

function applySecretaryUIVisibility() {
    document.getElementById('cardNewPatient').style.display = 'flex';
    document.getElementById('cardArchive').style.display = 'flex';
    document.getElementById('cardRxTemplate').style.display = 'none';
    document.getElementById('cardSpecialtiesDashboard').style.display = 'none';
    document.getElementById('cardDict').style.display = 'none';
    document.getElementById('cardAnalytics').style.display = 'none';
    document.getElementById('cardBackup').style.display = 'none';
    document.getElementById('cardTrash').style.display = 'none';
    document.getElementById('cardSettings').style.display = 'none';
    document.getElementById('cardPermissions').style.display = 'none';
}

function calculateVisitChildGrowth(visitId) {
    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    if (!patient) return;
    const visit = patient.visits.find(v => Number(v.visitId) === Number(visitId));
    if (!visit) return;

    const ageMonths = parseFloat(document.getElementById('pedsAgeMonths-' + visitId).value);
    const weight = parseFloat(document.getElementById('pedsWeight-' + visitId).value);
    const height = parseFloat(document.getElementById('pedsHeight-' + visitId).value);

    if (!ageMonths || isNaN(ageMonths) || ageMonths < 0) {
        alert('الرجاء إدخال عمر الطفل بالأشهر أولاً.');
        return;
    }

    let weightStatus = 'وزن طبيعي (Normal Weight - P15-P85)';
    let heightStatus = 'طول طبيعي (Normal Height - P15-P85)';
    let weightColor = '#166534';
    let heightColor = '#166534';

    const expectedWeight = (ageMonths * 0.5) + 3.3;
    const expectedHeight = (ageMonths * 1.5) + 50;

    if (!isNaN(weight)) {
        if (weight < expectedWeight * 0.8) {
            weightStatus = 'نحافة ملحوظة أو نقص بالوزن (< P3)';
            weightColor = '#b91c1c';
        } else if (weight > expectedWeight * 1.25) {
            weightStatus = 'زيادة وزن محتملة (> P85)';
            weightColor = '#c2410c';
        }
    }

    if (!isNaN(height)) {
        if (height < expectedHeight * 0.88) {
            heightStatus = 'قصر قامة / تقزم محتمل (< P3)';
            heightColor = '#b91c1c';
        } else if (height > expectedHeight * 1.12) {
            heightStatus = 'طول أعلى من المعدل';
            heightColor = '#0284c7';
        }
    }

    visit.pedsGrowthResult = '• <b>تقييم الوزن:</b> <span style="color:' + weightColor + '; font-weight:700;">' + weightStatus + '</span><br>' +
                             '• <b>تقييم الطول:</b> <span style="color:' + heightColor + '; font-weight:700;">' + heightStatus + '</span>';

    savePatientToCloudAndLocal(patient);
    renderVisits(patient.visits, false);
}

function openSpecialtiesDashboard() {
    navigateTo('specialtiesDashboardScreen', 'لوحة تحكم الاختصاصات', 'تخصيص وتفعيل الحقول الطبية');

    document.getElementById('mod_medHistory').checked = !!specialtyConfig.medHistory;
    document.getElementById('mod_chiefComplaint').checked = !!specialtyConfig.chiefComplaint;
    document.getElementById('mod_historyPresentIllness').checked = !!specialtyConfig.historyPresentIllness;
    document.getElementById('mod_reviewSystems').checked = !!specialtyConfig.reviewSystems;
    document.getElementById('mod_vitals').checked = !!specialtyConfig.vitals;
    document.getElementById('mod_labs').checked = !!specialtyConfig.labs;
    document.getElementById('mod_scans').checked = !!specialtyConfig.scans;
    document.getElementById('mod_notes').checked = !!specialtyConfig.notes;
    document.getElementById('mod_rx').checked = !!specialtyConfig.rx;
    document.getElementById('mod_attachments').checked = !!specialtyConfig.attachments;

    document.getElementById('mod_obsGyn').checked = !!specialtyConfig.obsGyn;
    document.getElementById('mod_ortho').checked = !!specialtyConfig.ortho;
    document.getElementById('mod_neuro').checked = !!specialtyConfig.neuro;
    document.getElementById('mod_peds').checked = !!specialtyConfig.peds;
    document.getElementById('mod_derm').checked = !!specialtyConfig.derm;
    document.getElementById('mod_ent').checked = !!specialtyConfig.ent;
    document.getElementById('mod_ophthal').checked = !!specialtyConfig.ophthal;
    document.getElementById('mod_cardio').checked = !!specialtyConfig.cardio;
}

function saveSpecialtiesDashboardConfig() {
    if (isSubscriptionExpired) {
        alert('التطبيق في وضع القراءة فقط.');
        return;
    }
    specialtyConfig = {
        medHistory: document.getElementById('mod_medHistory').checked,
        chiefComplaint: document.getElementById('mod_chiefComplaint').checked,
        historyPresentIllness: document.getElementById('mod_historyPresentIllness').checked,
        reviewSystems: document.getElementById('mod_reviewSystems').checked,
        vitals: document.getElementById('mod_vitals').checked,
        labs: document.getElementById('mod_labs').checked,
        scans: document.getElementById('mod_scans').checked,
        notes: document.getElementById('mod_notes').checked,
        rx: document.getElementById('mod_rx').checked,
        attachments: document.getElementById('mod_attachments').checked,
        obsGyn: document.getElementById('mod_obsGyn').checked,
        ortho: document.getElementById('mod_ortho').checked,
        neuro: document.getElementById('mod_neuro').checked,
        peds: document.getElementById('mod_peds').checked,
        derm: document.getElementById('mod_derm').checked,
        ent: document.getElementById('mod_ent').checked,
        ophthal: document.getElementById('mod_ophthal').checked,
        cardio: document.getElementById('mod_cardio').checked
    };

    saveSettingsToCloudAndLocal();
    alert('تم حفظ إعدادات لوحة تحكم الاختصاصات بنجاح!');
    showMainMenu();
}

function openPermissionsManager() {
    navigateTo('permissionsScreen', 'Secretary Management', 'Create account & permissions');
    document.getElementById('secEmailInput').value = secretaryAccount.email || '';
    document.getElementById('secPassInput').value = secretaryAccount.password || '';
}

async function saveSecretaryAccount() {
    if (isSubscriptionExpired) {
        alert('التطبيق في وضع القراءة فقط.');
        return;
    }
    const inputId = document.getElementById('secEmailInput').value.trim();
    const password = document.getElementById('secPassInput').value;

    if (!inputId || !password) {
        alert('Please enter both mobile/id and password.');
        return;
    }

    let email = inputId;
    let phone = inputId;
    if (!inputId.includes('@')) {
        email = inputId + '@clinic.com';
    }

    try {
        const userCred = await auth.createUserWithEmailAndPassword(email, password);
        const secUid = userCred.user.uid;
        secretaryAccount = { email: phone, password };

        if (currentUserId) {
            await db.collection('network_hierarchy').doc(currentUserId).set({
                secretaryEmail: email.toLowerCase(),
                secretaryPhone: phone,
                secretaryPassword: password
            }, { merge: true });

            await db.collection('network_hierarchy').doc(secUid).set({
                email: email.toLowerCase(),
                phone: phone,
                password: password,
                role: 'Secretary Node',
                doctorUid: currentUserId,
                isActivated: true,
                createdAt: new Date().toISOString()
            });
        }

        saveSettingsToCloudAndLocal();
        alert('Secretary account created and linked successfully!');
    } catch (e) {
        if (e.code === 'auth/email-already-in-use') {
            secretaryAccount = { email: phone, password };
            if (currentUserId) {
                await db.collection('network_hierarchy').doc(currentUserId).set({
                    secretaryEmail: email.toLowerCase(),
                    secretaryPhone: phone,
                    secretaryPassword: password
                }, { merge: true });
            }
            saveSettingsToCloudAndLocal();
            alert('Secretary account updated and linked successfully!');
        } else {
            alert('Error: ' + e.message);
        }
    }
}

async function deleteSecretaryAccount() {
    if (isSubscriptionExpired) return;
    if (confirm('Are you sure you want to delete secretary account?')) {
        secretaryAccount = { email: "", password: "" };
        document.getElementById('secEmailInput').value = '';
        document.getElementById('secPassInput').value = '';

        if (currentUserId) {
            await db.collection('network_hierarchy').doc(currentUserId).set({
                secretaryEmail: "",
                secretaryPhone: "",
                secretaryPassword: ""
            }, { merge: true });
        }

        saveSettingsToCloudAndLocal();
        alert('Secretary account revoked.');
    }
}

function saveSecretaryPermissions() {
    alert('Permissions saved.');
    showMainMenu();
}

function resetPassword() {
    const identifier = document.getElementById('authEmail').value;
    if (!identifier) { alert('Enter mobile/email first.'); return; }
    let resetEmail = identifier;
    if (!identifier.includes('@')) resetEmail = identifier + '@clinic.com';
    auth.sendPasswordResetEmail(resetEmail)
        .then(() => alert('Reset link sent!'))
        .catch(err => alert(err.message));
}

function logoutUser() {
    if (!isSubscriptionExpired) {
        autoSaveMedicalRecord();
    }
    sessionStorage.clear();
    clearSharedRxCacheOnAccountSwitch();
    currentDoctorRxImage = '';
    if (patientsListenerUnsubscribe) patientsListenerUnsubscribe();
    if (typeof _doctorHeaderAvatarUnsubscribe === 'function') {
        _doctorHeaderAvatarUnsubscribe();
        _doctorHeaderAvatarUnsubscribe = null;
    }
    if (typeof _accountDeletionWatcherUnsubscribe === 'function') {
        _accountDeletionWatcherUnsubscribe();
        _accountDeletionWatcherUnsubscribe = null;
    }
    renderDoctorHeaderAvatarImage('');
    auth.signOut().then(() => {
        currentUserId = null;
        isUserSecretary = false;
        isSubscriptionExpired = false;
        patients = [];
        trashBin = [];
        document.getElementById('appContainer').style.display = 'none';
        document.getElementById('authScreen').style.display = 'flex';
    });
}

function openBackupManager() {
    navigateTo('backupScreen', 'Backup Manager', 'Export and restore data');
    document.getElementById('backupFileInput').value = '';
}

function exportJsonBackup() {
    const ownerUid = getActiveRxOwnerUid();
    const accountRxImage = localStorage.getItem(getRxImageStorageKey(ownerUid)) || currentDoctorRxImage || '';
    const accountRxLayout = getRxLayoutForOwner(ownerUid);

    const backupData = {
        exportDate: new Date().toISOString(),
        version: "17.86",
        ownerUid: ownerUid,
        patients: patients,
        trashBin: trashBin,
        medicalDict: medicalDict,
        rxImage: accountRxImage,
        rxLayout: accountRxLayout,
        secretaryAccount: secretaryAccount,
        specialtyConfig: specialtyConfig
    };

    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(backupData, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", "Clinic_Master_Backup_" + getTodayFormatted() + ".json");
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    alert('Backup exported successfully!');
}

function restoreFromUploadedFile(input) {
    if (isSubscriptionExpired) {
        alert('التطبيق في وضع القراءة فقط.');
        return;
    }
    if (input.files && input.files[0]) {
        const file = input.files[0];
        const reader = new FileReader();

        reader.onload = function (e) {
            try {
                const parsed = JSON.parse(e.target.result);
                if (!parsed.patients || !Array.isArray(parsed.patients)) {
                    alert('Invalid backup file.');
                    return;
                }

                if (confirm('Restore data with (' + parsed.patients.length + ') patients?')) {
                    const ownerUid = getActiveRxOwnerUid();
                    patients = parsed.patients;
                    trashBin = parsed.trashBin || [];
                    medicalDict = parsed.medicalDict || medicalDict;

                    if (parsed.rxImage && ownerUid && ownerUid !== 'guest') {
                        currentDoctorRxImage = parsed.rxImage;
                        localStorage.setItem(getRxImageStorageKey(ownerUid), parsed.rxImage);
                    }
                    if (parsed.rxLayout && ownerUid && ownerUid !== 'guest') {
                        saveRxLayoutForOwner(ownerUid, parsed.rxLayout);
                    }
                    if (parsed.secretaryAccount) secretaryAccount = parsed.secretaryAccount;
                    if (parsed.specialtyConfig) specialtyConfig = parsed.specialtyConfig;

                    if (ownerUid && ownerUid !== 'guest') {
                        localStorage.setItem('clinic_trash_' + ownerUid, JSON.stringify(trashBin));
                    }
                    saveSettingsToCloudAndLocal();
                    syncLocalDataToCloud();

                    alert('Backup restored successfully!');
                    showMainMenu();
                }
            } catch (err) {
                alert('Error: ' + err.message);
            }
        };
        reader.readAsText(file);
    }
}

function openAccountSettings() {
    navigateTo('settingsScreen', 'Account Settings', 'Change email and password');
    const user = auth.currentUser;
    if (user) {
        document.getElementById('currentAccountEmail').value = user.email || '';
    }
    document.getElementById('newAccountEmail').value = '';
    document.getElementById('confirmEmailPass').value = '';
    document.getElementById('newAccountPassword').value = '';
}

function updateAccountEmail() {
    const newEmail = document.getElementById('newAccountEmail').value.trim();
    const password = document.getElementById('confirmEmailPass').value;
    const user = auth.currentUser;

    if (!newEmail || !password) {
        alert('Please enter new email and current password.');
        return;
    }

    const credential = firebase.auth.EmailAuthProvider.credential(user.email, password);
    user.reauthenticateWithCredential(credential).then(() => {
        user.updateEmail(newEmail).then(() => {
            alert('Email updated!');
            document.getElementById('currentAccountEmail').value = newEmail;
        }).catch(error => alert('Error: ' + error.message));
    }).catch(error => alert('Incorrect password: ' + error.message));
}

function updateAccountPassword() {
    const newPass = document.getElementById('newAccountPassword').value;
    const user = auth.currentUser;

    if (!newPass || newPass.length < 6) {
        alert('Password must be at least 6 characters.');
        return;
    }

    if (confirm('Change password?')) {
        user.updatePassword(newPass).then(() => {
            alert('Password changed!');
            document.getElementById('newAccountPassword').value = '';
        }).catch(error => alert('Error: ' + error.message));
    }
}

function sendPasswordResetEmailFromSettings() {
    const user = auth.currentUser;
    if (!user || !user.email) return;

    auth.sendPasswordResetEmail(user.email).then(() => {
        alert('Reset email sent!');
    }).catch(error => alert('Error: ' + error.message));
}

function openRxTemplateManager() {
    const ownerUid = getActiveRxOwnerUid();
    const activeRxImg = loadRxTemplateForOwner(ownerUid);

    navigateTo('rxTemplateScreen', 'RX Template', 'Header customization');
    const previewImg = document.getElementById('rxPreviewImg');
    const noText = document.getElementById('noRxText');

    if (activeRxImg) {
        previewImg.src = activeRxImg;
        previewImg.style.display = 'block';
        noText.style.display = 'none';
    } else {
        previewImg.src = '';
        previewImg.style.display = 'none';
        noText.style.display = 'block';
    }
}

function saveRxTemplateImage() {
    if (isSubscriptionExpired) {
        alert('التطبيق في وضع القراءة فقط.');
        return;
    }

    const ownerUid = getActiveRxOwnerUid();
    if (!ownerUid || ownerUid === 'guest') {
        alert('يرجى تسجيل الدخول أولاً لحفظ قالب الروشتة في حسابك.');
        return;
    }

    const fileInput = document.getElementById('rxImageFileInput');
    if (fileInput.files && fileInput.files[0]) {
        const file = fileInput.files[0];
        const reader = new FileReader();
        reader.onload = function (e) {
            const img = new Image();
            img.src = e.target.result;
            img.onload = function () {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');

                let width = img.width;
                let height = img.height;
                const maxDim = 900;

                if (width > height && width > maxDim) {
                    height = Math.round((height * maxDim) / width);
                    width = maxDim;
                } else if (height > maxDim) {
                    width = Math.round((width * maxDim) / height);
                    height = maxDim;
                }

                canvas.width = width;
                canvas.height = height;
                ctx.drawImage(img, 0, 0, width, height);

                const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.70);
                currentDoctorRxImage = compressedDataUrl;
                localStorage.setItem(getRxImageStorageKey(ownerUid), compressedDataUrl);

                saveSettingsToCloudAndLocal();
                alert('تم حفظ قالب الروشتة في حسابك بنجاح!');
                openRxTemplateManager();
            };
        };
        reader.readAsDataURL(file);
    } else {
        alert('Please select an image.');
    }
}

async function scanFromDesktopScanner(visitId) {
    alert("جاري الاتصال بالسكانر المكتبي وسحب المستند...");

    try {
        const response = await fetch('http://localhost:5000/scan', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            }
        });

        const data = await response.json();

        if (data.success && data.image) {
            const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
            if (!patient) return;
            const visit = patient.visits.find(v => Number(v.visitId) === Number(visitId));
            if (!visit) return;

            if (!visit.attachments) visit.attachments = [];
            visit.attachments.push({ name: "Desktop_Scan_" + Date.now() + ".jpg", dataUrl: data.image });

            savePatientToCloudAndLocal(patient);
            renderVisits(patient.visits, false);
            alert("تم سحب المستند من السكانر وتخزينه بنجاح!");
        } else {
            alert("تعذر السحب من السكانر: " + (data.error || "تأكد من توصيل الجهاز."));
        }
    } catch (err) {
        console.error(err);
        alert("فشل الاتصال بالجسر المحلي. تأكد أن نافذة البايثون السوداء تعمل على حاسوب العيادة.");
    }
}

function openNetworkHierarchy() {
    navigateTo('networkScreen', 'قاعدة بيانات المشتركين', 'إدارة الاشتراكات والتجديد المركزي');
    const container = document.getElementById('networkTreeContainer');
    container.innerHTML = '<p style="text-align:center; color:#64748b;">جاري تحميل المشتركين...</p>';

    if (!navigator.onLine) {
        container.innerHTML = '<p style="text-align:center; color:#b91c1c;">الاتصال بالإنترنت مطلوب.</p>';
        return;
    }

    db.collection('network_hierarchy').get().then(snapshot => {
        if (snapshot.empty) {
            container.innerHTML = '<p style="text-align:center; color:#64748b;">لا يوجد مشتركين حالياً.</p>';
            return;
        }

        let usersList = [];
        snapshot.forEach(doc => {
            let data = doc.data();
            if (data.deletedByFounder === true || data.isDeleted === true || data.accountStatus === 'deleted') return;
            data.uid = doc.id;

            let daysLeft = 0;
            if (data.expiryDate) {
                let diffTime = new Date(data.expiryDate).getTime() - new Date().getTime();
                daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                if (daysLeft < 0) daysLeft = 0;
            }
            data.calculatedDaysLeft = daysLeft;
            usersList.push(data);
        });

        usersList.sort((a, b) => a.calculatedDaysLeft - b.calculatedDaysLeft);

        container.innerHTML = '';

        usersList.forEach(data => {
            const nodeUid = data.uid;
            const userEmail = data.email || data.secretaryEmail || 'مستخدم';
            const currentDocName = data.doctorName || 'غير مسجل';
            const founderMail = (typeof FOUNDER_EMAIL !== 'undefined') ? FOUNDER_EMAIL.toLowerCase() : "admin@clinic.com";
            const isFounder = userEmail.toLowerCase() === founderMail || userEmail.toLowerCase() === "qqasim714@gmail.com";
            const hasAvatar = !!(data.doctorAvatarBase64 || data.avatarUrl);

            if (data.role === 'Secretary Node') return;

            const card = document.createElement('div');
            card.className = 'node-card';
            card.style.cssText = 'display:flex; flex-direction:column; margin-bottom:12px; padding:14px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; gap:8px;';

            let daysBadgeColor = data.calculatedDaysLeft <= 7 ? '#fee2e2' : '#f0fdfa';
            let daysTextColor = data.calculatedDaysLeft <= 7 ? '#b91c1c' : '#0f766e';

            let actionsHtml = '';
            if (!isFounder) {
                const safeName = String(currentDocName).replace(/'/g, "\\'");
                const safeEmail = String(userEmail).replace(/'/g, "\\'");
                actionsHtml = `
                    <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:6px; border-top:1px dashed #cbd5e1; padding-top:8px;">
                        <button type="button" onclick="promptFounderUploadAvatar('${nodeUid}', '${safeName}', '${safeEmail}')" style="background:#f0fdfa; color:#0f766e; border:1px solid #99f6e4; border-radius:6px; padding:6px 10px; font-size:0.75rem; cursor:pointer; font-weight:700;"><i class="fa-solid fa-image"></i> ${hasAvatar ? 'تغيير صورة الدكتور' : 'إضافة صورة للدكتور'}</button>
                        <button type="button" onclick="founderExtendSubscription('${nodeUid}', 7)" style="background:#e0f2fe; color:#0369a1; border:none; border-radius:6px; padding:6px 10px; font-size:0.75rem; cursor:pointer; font-weight:700;"><i class="fa-solid fa-plus"></i> أسبوع (7 أيام)</button>
                        <button type="button" onclick="founderExtendSubscription('${nodeUid}', 14)" style="background:#ccfbf1; color:#0f766e; border:none; border-radius:6px; padding:6px 10px; font-size:0.75rem; cursor:pointer; font-weight:700;"><i class="fa-solid fa-plus"></i> أسبوعين (14 يوم)</button>
                        <button type="button" onclick="founderExtendSubscription('${nodeUid}', 365)" style="background:#fef3c7; color:#d97706; border:none; border-radius:6px; padding:6px 10px; font-size:0.75rem; cursor:pointer; font-weight:700;"><i class="fa-solid fa-calendar-days"></i> سنة (365 يوم)</button>
                        <button type="button" onclick="promptFounderEditName('${nodeUid}', '${safeName}', '${safeEmail}')" style="background:#f1f5f9; color:#334155; border:none; border-radius:6px; padding:6px 10px; font-size:0.75rem; cursor:pointer;"><i class="fa-solid fa-pen"></i> تعديل الاسم</button>
                        <button type="button" onclick="promptFounderDeleteNode('${nodeUid}', '${safeEmail}')" style="background:#fee2e2; color:#ef4444; border:none; border-radius:6px; padding:6px 10px; font-size:0.75rem; cursor:pointer;"><i class="fa-solid fa-trash"></i> حذف</button>
                    </div>
                `;
            }

            const avatarThumbHtml = hasAvatar
                ? `<img src="${data.doctorAvatarBase64 || data.avatarUrl}" alt="Avatar" style="width:38px; height:38px; border-radius:50%; object-fit:cover; border:1.5px solid #0d9488; flex-shrink:0;">`
                : `<span style="width:38px; height:38px; border-radius:50%; background:#e2e8f0; color:#475569; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;"><i class="fa-solid fa-user-doctor"></i></span>`;

            card.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                    <div class="node-info" style="display:flex; align-items:flex-start; gap:10px;">
                        ${avatarThumbHtml}
                        <div>
                            <h5 style="margin:0; font-size:0.9rem; color:#0f172a;">${currentDocName}</h5>
                            <p style="margin:2px 0; font-size:0.78rem; color:#64748b;"><i class="fa-solid fa-envelope"></i> ${userEmail}</p>
                            <p style="margin:0; font-size:0.75rem; color:#64748b;"><b>كلمة المرور:</b> ${data.password || 'N/A'}</p>
                        </div>
                    </div>
                    <div style="display:flex; flex-direction:column; align-items:flex-end; gap:4px;">
                        <span style="font-size:0.78rem; padding:3px 8px; background:${daysBadgeColor}; color:${daysTextColor}; border-radius:6px; font-weight:800;">
                            ⏳ المتبقي: ${data.calculatedDaysLeft} يوم
                        </span>
                        <span style="font-size:0.68rem; color:#94a3b8;">${data.expiryDate ? 'ينتهي في: ' + data.expiryDate.split('T')[0] : 'غير مفعل'}</span>
                    </div>
                </div>
                ${actionsHtml}
            `;
            container.appendChild(card);
        });
    }).catch(err => {
        container.innerHTML = '<p style="text-align:center; color:#b91c1c;">خطأ في تحميل بيانات المشتركين.</p>';
        console.error("Network load error:", err);
    });
}

async function founderExtendSubscription(targetUid, daysToAdd) {
    if (!navigator.onLine) {
        alert('الاتصال بالإنترنت مطلوب لتجديد الاشتراك.');
        return;
    }

    try {
        const userDocRef = db.collection('network_hierarchy').doc(targetUid);
        const docSnap = await userDocRef.get();

        if (!docSnap.exists) {
            alert('لم يتم العثور على بيانات هذا المستخدم.');
            return;
        }

        const userData = docSnap.data();
        let baseDate = new Date();

        if (userData.expiryDate) {
            let existingExpiryTime = new Date(userData.expiryDate).getTime();
            let nowTime = new Date().getTime();
            if (existingExpiryTime > nowTime) {
                baseDate = new Date(userData.expiryDate);
            }
        }

        baseDate.setDate(baseDate.getDate() + Number(daysToAdd));
        const newExpiryIso = baseDate.toISOString();

        await userDocRef.set({
            expiryDate: newExpiryIso,
            isActivated: true,
            extendedByFounderAt: new Date().toISOString()
        }, { merge: true });

        alert(`✅ تم تجديد الاشتراك بنجاح وإضافة (${daysToAdd} يوم) للمشترك!`);
        openNetworkHierarchy();

    } catch (err) {
        alert('خطأ أثناء التجديد: ' + err.message);
    }
}

function promptFounderEditName(nodeUid, currentName, userEmail) {
    targetNodeUidForNameEdit = nodeUid;

    let modal = document.getElementById('founderEditNameModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'founderEditNameModal';
        modal.style.cssText = 'display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.5); z-index:9999; justify-content:center; align-items:center;';
        modal.innerHTML = `
            <div style="background:#fff; padding:20px; border-radius:12px; width:90%; max-width:400px; box-shadow:0 4px 20px rgba(0,0,0,0.2);">
                <h3 style="margin-top:0; color:#0f172a; font-size:1.1rem; margin-bottom:10px;">تعديل اسم العيادة / الطبيب</h3>
                <p id="editNameTargetEmail" style="font-size:0.8rem; color:#64748b; margin-bottom:10px;"></p>
                <div class="input-wrapper" style="margin-bottom:15px;">
                    <input type="text" id="founderInputDoctorName" placeholder="أدخل الاسم البارز الجديد..." style="width:100%; padding:10px; border:1px solid #cbd5e1; border-radius:8px; font-size:0.9rem; outline:none;">
                </div>
                <div style="display:flex; justify-content:flex-end; gap:8px;">
                    <button type="button" onclick="closeFounderEditNameModal()" style="background:#e2e8f0; color:#334155; border:none; border-radius:8px; padding:8px 16px; font-weight:700; cursor:pointer;">إلغاء</button>
                    <button type="button" onclick="executeFounderUpdateDoctorName()" style="background:#0d9488; color:#fff; border:none; border-radius:8px; padding:8px 16px; font-weight:700; cursor:pointer;">حفظ التعديل</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    const emailEl = document.getElementById('editNameTargetEmail');
    if (emailEl) emailEl.innerText = userEmail;

    const inputEl = document.getElementById('founderInputDoctorName');
    if (inputEl) inputEl.value = currentName !== 'غير مسجل' ? currentName : '';

    modal.style.display = 'flex';
}

function closeFounderEditNameModal() {
    const modal = document.getElementById('founderEditNameModal');
    if (modal) modal.style.display = 'none';
    targetNodeUidForNameEdit = null;
}

async function executeFounderUpdateDoctorName() {
    const nameInput = document.getElementById('founderInputDoctorName');
    const newName = nameInput ? nameInput.value.trim() : "";
    if (!targetNodeUidForNameEdit) return;

    try {
        await db.collection('network_hierarchy').doc(targetNodeUidForNameEdit).set({
            doctorName: newName || "نظام عيادة ماستر"
        }, { merge: true });

        closeFounderEditNameModal();
        alert('تم تحديث اسم الطبيب/العيادة بنجاح!');
        openNetworkHierarchy();
    } catch (e) {
        alert('خطأ أثناء التحديث: ' + e.message);
    }
}

function promptFounderDeleteNode(nodeUid, nodeEmail) {
    targetNodeUidToDelete = nodeUid;
    targetNodeEmailToDelete = nodeEmail;

    let modal = document.getElementById('founderDeleteModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'founderDeleteModal';
        modal.style.cssText = 'display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.5); z-index:9999; justify-content:center; align-items:center;';
        modal.innerHTML = `
            <div style="background:#fff; padding:20px; border-radius:12px; width:90%; max-width:400px; box-shadow:0 4px 20px rgba(0,0,0,0.2);">
                <h3 style="margin-top:0.1rem; color:#ef4444; font-size:1.1rem; margin-bottom:10px;"><i class="fa-solid fa-triangle-exclamation"></i> حذف الحساب</h3>
                <p style="font-size:0.85rem; color:#334155; margin-bottom:5px;">هل أنت متأكد من حذف الحساب الآتي نهائياً من قاعدة البيانات وFirebase؟</p>
                <p id="delTargetEmailDisplay" style="font-size:0.8rem; font-weight:700; color:#0f172a; margin-bottom:10px;"></p>
                <div class="input-wrapper" style="margin-bottom:15px;">
                    <input type="password" id="founderConfirmPassInput" placeholder="أدخل كلمة مرور المؤسس للتأكيد..." style="width:100%; padding:10px; border:1px solid #cbd5e1; border-radius:8px; font-size:0.9rem; outline:none;">
                </div>
                <div style="display:flex; justify-content:flex-end; gap:8px;">
                    <button type="button" onclick="closeFounderDeleteModal()" style="background:#e2e8f0; color:#334155; border:none; border-radius:8px; padding:8px 16px; font-weight:700; cursor:pointer;">إلغاء</button>
                    <button type="button" onclick="executeFounderDeleteAccount()" style="background:#ef4444; color:#fff; border:none; border-radius:8px; padding:8px 16px; font-weight:700; cursor:pointer;">تأكيد الحذف</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    const emailDisplay = document.getElementById('delTargetEmailDisplay');
    if (emailDisplay) emailDisplay.innerText = nodeEmail;

    const passInput = document.getElementById('founderConfirmPassInput');
    if (passInput) passInput.value = '';

    modal.style.display = 'flex';
}

function closeFounderDeleteModal() {
    const modal = document.getElementById('founderDeleteModal');
    if (modal) modal.style.display = 'none';
    targetNodeUidToDelete = null;
    targetNodeEmailToDelete = null;
}

async function executeFounderDeleteAccount() {
    const passInput = document.getElementById('founderConfirmPassInput');
    const inputPass = passInput ? passInput.value : "";
    if (!inputPass) return;

    try {
        const founderDoc = await db.collection('network_hierarchy').doc(currentUserId).get();
        if (founderDoc.exists && founderDoc.data().password && inputPass !== founderDoc.data().password) {
            alert('Incorrect password.');
            return;
        }

        if (!targetNodeUidToDelete) return;
        const targetUid = String(targetNodeUidToDelete);
        const targetEmail = String(targetNodeEmailToDelete || '').toLowerCase();

        await db.collection('deleted_accounts').doc(targetUid).set({
            uid: targetUid,
            email: targetEmail,
            reason: 'deleted_by_founder',
            message: DEFAULT_FOUNDER_DELETED_MESSAGE,
            deletedBy: currentUserId || 'founder',
            deletedAt: new Date().toISOString()
        }, { merge: true });

        await db.collection('users_data').doc(targetUid).collection('notifications').add({
            title: 'تنبيه الحساب',
            message: DEFAULT_FOUNDER_DELETED_MESSAGE,
            type: 'account_deleted',
            read: false,
            createdAt: new Date().toISOString()
        }).catch(() => {});

        await db.collection('network_hierarchy').doc(targetUid).delete().catch(() => {});
        await deleteFirestoreSubcollection(db.collection('users_data').doc(targetUid).collection('patients')).catch(() => {});
        await db.collection('users_data').doc(targetUid).delete().catch(() => {});

        const authRes = await invokeCloudDeleteAuthUser(targetUid, targetEmail);

        closeFounderDeleteModal();
        if (authRes && authRes.success) {
            alert('✅ تم حذف الحساب وإرسال إشعار الحذف وتسجيل الخروج للمستخدم وحذفه من Firebase Auth.');
        } else {
            alert('✅ تم حذف الحساب وإرسال إشعار الحذف وتسجيل الخروج للمستخدم.');
        }
        openNetworkHierarchy();
    } catch (e) {
        alert('Error: ' + e.message);
    }
}

function openAnalyticsDashboard() {
    navigateTo('analyticsScreen', 'Clinic Analytics', 'Smart performance');
    updateFounderStorageVisibility();

    const totalPatients = patients.length;
    let todayVisitsCount = 0;
    let maleCount = 0;
    let femaleCount = 0;
    const todayStr = getTodayFormatted();
    const drugFrequency = {};

    patients.forEach(p => {
        if (p.gender === 'Male') maleCount++;
        else if (p.gender === 'Female') femaleCount++;

        if (p.visits) {
            p.visits.forEach(v => {
                if (v.date === todayStr) todayVisitsCount++;
                if (v.drugs) {
                    v.drugs.split('\n').forEach(line => {
                        let cleanDrug = line.replace(/^\d+[-–]\s*/, '').trim();
                        if (cleanDrug) drugFrequency[cleanDrug] = (drugFrequency[cleanDrug] || 0) + 1;
                    });
                }
            });
        }
    });

    document.getElementById('statTotalPatients').innerText = totalPatients;
    document.getElementById('statTodayVisits').innerText = todayVisitsCount;
    document.getElementById('statMaleCount').innerText = maleCount;
    document.getElementById('statFemaleCount').innerText = femaleCount;

    const totalGender = maleCount + femaleCount;
    const malePct = totalGender > 0 ? Math.round((maleCount / totalGender) * 100) : 50;
    const femalePct = totalGender > 0 ? 100 - malePct : 50;

    document.getElementById('ratioMaleBar').style.width = malePct + '%';
    document.getElementById('ratioFemaleBar').style.width = femalePct + '%';
    document.getElementById('ratioMaleText').innerText = 'Male: ' + malePct + '%';
    document.getElementById('ratioFemaleText').innerText = 'Female: ' + femalePct + '%';

    const sortedDrugs = Object.entries(drugFrequency).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const topDrugsContainer = document.getElementById('topDrugsList');

    topDrugsContainer.innerHTML = sortedDrugs.length === 0
        ? '<p style="font-size:0.8rem; color:#64748b; text-align:center;">No data.</p>'
        : sortedDrugs.map(([drug, count], idx) =>
            '<div style="display:flex; justify-content:space-between; align-items:center; background:#f8fafc; border:1px solid #e2e8f0; padding:8px 12px; border-radius:10px; font-size:0.85rem; font-weight:600;">' +
            '<span>' + (idx + 1) + '. ' + drug + '</span>' +
            '<span style="background:#ccfbf1; color:#0f766e; padding:2px 8px; border-radius:6px; font-size:0.75rem;">' + count + ' times</span>' +
            '</div>'
        ).join('');
}

// ==========================================
// Founder Firebase Storage Monitor (Exact Paths for Clinic Master)
// ==========================================
function isCurrentUserFounder() {
    const founderMail = (typeof FOUNDER_EMAIL !== 'undefined') ? FOUNDER_EMAIL.toLowerCase() : "admin@clinic.com";
    let email = "";
    if (typeof auth !== "undefined" && auth && auth.currentUser && auth.currentUser.email) {
        email = auth.currentUser.email;
    } else if (typeof firebase !== "undefined" && firebase.auth && firebase.auth().currentUser && firebase.auth().currentUser.email) {
        email = firebase.auth().currentUser.email;
    }
    const cleanEmail = String(email).trim().toLowerCase();
    return cleanEmail === founderMail || cleanEmail === "qqasim714@gmail.com";
}

function updateFounderStorageVisibility() {
    const box = document.getElementById("founderStorageBox");
    if (!box) return;
    const isFounder = isCurrentUserFounder();
    box.style.display = isFounder ? "block" : "none";
    if (isFounder) {
        calculateTotalFirebaseStorage();
    }
}

async function calculateTotalFirebaseStorage() {
    if (!isCurrentUserFounder()) return;

    const resultEl = document.getElementById("firebaseStorageUsageText");
    const breakdownEl = document.getElementById("firebaseStorageBreakdown");
    if (resultEl) resultEl.innerHTML = "⏳ جاري فحص المسارات الحقيقية في Firestore...";
    if (breakdownEl) breakdownEl.innerHTML = "";

    try {
        const firestoreDb = (typeof db !== "undefined") ? db : (typeof firebase !== "undefined" && firebase.firestore ? firebase.firestore() : null);
        if (!firestoreDb) {
            if (resultEl) resultEl.innerHTML = "⚠️ خدمة Firestore غير متاحة.";
            return;
        }

        let hierarchyBytes = 0, hierarchyDocs = 0;
        let usersDataBytes = 0, usersDataDocs = 0;
        let patientsBytes = 0, patientsDocs = 0;
        let visitsCount = 0;
        let dictBytes = 0, dictItemsCount = 0;
        let trashBytes = 0, trashItemsCount = 0;
        let errorsList = [];

        const uidSet = new Set();

        try {
            const hSnap = await firestoreDb.collection("network_hierarchy").get();
            hSnap.forEach(doc => {
                const d = doc.data() || {};
                hierarchyBytes += new Blob([JSON.stringify(d)]).size + doc.id.length + 32;
                hierarchyDocs++;
                uidSet.add(doc.id);
                if (d.doctorUid) uidSet.add(d.doctorUid);
            });
        } catch (e) {
            errorsList.push("network_hierarchy: " + e.message);
        }

        try {
            const uSnap = await firestoreDb.collection("users_data").get();
            uSnap.forEach(doc => {
                const d = doc.data() || {};
                usersDataBytes += new Blob([JSON.stringify(d)]).size + doc.id.length + 32;
                usersDataDocs++;
                uidSet.add(doc.id);

                if (d.dictionary) {
                    dictBytes += new Blob([JSON.stringify(d.dictionary)]).size;
                    Object.values(d.dictionary).forEach(arr => {
                        if (Array.isArray(arr)) dictItemsCount += arr.length;
                    });
                }

                if (Array.isArray(d.trashBin)) {
                    trashBytes += new Blob([JSON.stringify(d.trashBin)]).size;
                    trashItemsCount += d.trashBin.length;
                }
            });
        } catch (e) {
            errorsList.push("users_data: " + e.message);
        }

        for (const uid of uidSet) {
            try {
                const pSnap = await firestoreDb.collection("users_data").doc(uid).collection("patients").get();
                pSnap.forEach(pDoc => {
                    const pData = pDoc.data() || {};
                    patientsBytes += new Blob([JSON.stringify(pData)]).size + pDoc.id.length + 32;
                    patientsDocs++;
                    if (Array.isArray(pData.visits)) {
                        visitsCount += pData.visits.length;
                    }
                });
            } catch (e) {}
        }

        const totalBytes = hierarchyBytes + usersDataBytes + patientsBytes;
        const totalDocs = hierarchyDocs + usersDataDocs + patientsDocs;
        const usedMBNum = totalBytes / (1024 * 1024);
        const usedMB = usedMBNum.toFixed(4);
        const usedKB = (totalBytes / 1024).toFixed(1);
        const freeLimitMB = 1024;
        const percent = ((usedMBNum / freeLimitMB) * 100).toFixed(4);

        if (resultEl) {
            resultEl.innerHTML = `
                <b>${usedMB} MB</b> (${usedKB} KB) من أصل <b>${freeLimitMB} MB</b> (<b>${percent}%</b>)
                <br><span style="font-size:0.75rem; color:#64748b;">إجمالي الوثائق المفحوصة: <b>${totalDocs}</b> | إجمالي الزيارات المسجلة: <b>${visitsCount}</b></span>
                ${errorsList.length > 0 ? `<div style="font-size:0.72rem; color:#b91c1c; margin-top:4px;">⚠️ ${errorsList.join(" | ")}</div>` : ""}
            `;
        }

        if (breakdownEl) {
            const rows = [
                {
                    label: "سجلات المرضى والزيارات (users_data/.../patients)",
                    meta: `${(patientsBytes / (1024 * 1024)).toFixed(4)} MB (${patientsDocs} مريض / ${visitsCount} زيارة)`
                },
                {
                    label: "بيانات العيادات والإعدادات (users_data)",
                    meta: `${(usersDataBytes / (1024 * 1024)).toFixed(4)} MB (${usersDataDocs} عيادة)`
                },
                {
                    label: "المشتركون والحسابات (network_hierarchy)",
                    meta: `${(hierarchyBytes / (1024 * 1024)).toFixed(4)} MB (${hierarchyDocs} حساب)`
                },
                {
                    label: "القاموس الطبي المضمّن (dictionary)",
                    meta: `${(dictBytes / 1024).toFixed(1)} KB (${dictItemsCount} مصطلح)`
                },
                {
                    label: "سلة المحذوفات المضمّنة (trashBin)",
                    meta: `${(trashBytes / 1024).toFixed(1)} KB (${trashItemsCount} عنصر)`
                }
            ];

            breakdownEl.innerHTML = rows.map(r => `
                <div class="storage-col-row">
                    <span><b>${r.label}</b></span>
                    <span class="storage-col-meta">${r.meta}</span>
                </div>
            `).join("");
        }
    } catch (error) {
        if (resultEl) {
            resultEl.innerHTML = "⚠️ تعذر حساب المساحة: " + error.message;
        }
        console.error(error);
    }
}

function openBmiCalculator(visitId) {
    currentVisitIdForModal = visitId;
    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    if (!patient) return;
    const visit = patient.visits.find(v => Number(v.visitId) === Number(visitId));
    if (!visit) return;

    document.getElementById('bmiWeight').value = visit.bmiWeight || '';
    document.getElementById('bmiHeight').value = visit.bmiHeight || '';
    calculateBmiLive();
    document.getElementById('bmiCalculatorModal').style.display = 'flex';
}

function closeBmiModal() {
    if (!isSubscriptionExpired && currentVisitIdForModal && currentPatientId) {
        const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
        if (patient) {
            const visit = patient.visits.find(v => Number(v.visitId) === Number(currentVisitIdForModal));
            if (visit) {
                const w = document.getElementById('bmiWeight').value;
                const h = document.getElementById('bmiHeight').value;
                visit.bmiWeight = w;
                visit.bmiHeight = h;
                if (w && h && Number(h) > 0) {
                    const hM = Number(h) / 100;
                    visit.bmiScore = (Number(w) / (hM * hM)).toFixed(1);
                } else {
                    visit.bmiScore = '';
                }
                savePatientToCloudAndLocal(patient);
                renderVisits(patient.visits, false);
            }
        }
    }
    document.getElementById('bmiCalculatorModal').style.display = 'none';
}

function calculateBmiLive() {
    const w = parseFloat(document.getElementById('bmiWeight').value);
    const h = parseFloat(document.getElementById('bmiHeight').value);
    const scoreDisplay = document.getElementById('bmiScoreDisplay');
    const badgeContainer = document.getElementById('bmiBadgeContainer');

    if (!w || !h || w <= 0 || h <= 0) {
        scoreDisplay.innerText = '—';
        badgeContainer.innerHTML = '<span class="bmi-badge" style="background:#f1f5f9; color:#64748b;">أدخل الوزن والطول للحساب</span>';
        return;
    }

    const hM = h / 100;
    const bmi = (w / (hM * hM)).toFixed(1);
    scoreDisplay.innerText = bmi;

    let badgeText = '';
    let badgeStyle = '';

    if (bmi < 18.5) {
        badgeText = 'نحافة (Underweight: ' + bmi + ')';
        badgeStyle = 'background:#fef3c7; color:#d97706;';
    } else if (bmi >= 18.5 && bmi <= 24.9) {
        badgeText = 'وزن طبيعي (Normal: ' + bmi + ')';
        badgeStyle = 'background:#dcfce7; color:#15803d;';
    } else if (bmi >= 25 && bmi <= 29.9) {
        badgeText = 'زيادة وزن (Overweight: ' + bmi + ')';
        badgeStyle = 'background:#ffedd5; color:#c2410c;';
    } else {
        badgeText = 'سمنة (Obese: ' + bmi + ')';
        badgeStyle = 'background:#fee2e2; color:#b91c1c;';
    }

    badgeContainer.innerHTML = '<span class="bmi-badge" style="' + badgeStyle + '">' + badgeText + '</span>';
}

function autoResizeTextarea(textarea) {
    textarea.style.height = 'auto';
    textarea.style.height = (textarea.scrollHeight) + 'px';
}

function handleDrugsInput(textarea, visitId) {
    if (isUserSecretary || isSubscriptionExpired) return;
    autoResizeTextarea(textarea);
    handleCleanLiveInput(textarea, 'drugs', visitId);
}

function handleDrugsKeyDown(event, textarea, visitId) {
    if (event.key === 'Enter') {
        event.preventDefault();
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        textarea.value = textarea.value.substring(0, start) + '\n\n' + textarea.value.substring(end);
        textarea.selectionStart = textarea.selectionEnd = start + 2;
        autoResizeTextarea(textarea);
        handleCleanLiveInput(textarea, 'drugs', visitId);
    }
}

function handleCleanLiveInput(textarea, category, visitId) {
    if (isUserSecretary || isSubscriptionExpired) return;
    autoResizeTextarea(textarea);
    const val = textarea.value;
    const box = document.getElementById('suggestions-' + category + '-' + visitId);
    const saveBar = document.getElementById('save-bar-' + category + '-' + visitId);

    if (!val || val.length < 1) {
        if (box) box.style.display = 'none';
        if (saveBar) saveBar.style.display = 'none';
        updateVisitFieldData(visitId, category, textarea.value);
        return;
    }

    const lines = val.split('\n');
    const currentLine = lines[lines.length - 1].trim();

    if (currentLine.length > 0) {
        if (saveBar) {
            saveBar.style.display = 'flex';
            const textSpan = document.getElementById('line-text-' + category + '-' + visitId);
            if (textSpan) textSpan.innerText = currentLine;
        }
        let dictKey = category;
        if (category === 'chiefComplaint') dictKey = 'chief_complaint';
        else if (category === 'historyPresentIllness') dictKey = 'history_present';
        else if (category === 'reviewSystems') dictKey = 'review_systems';
        else if (category === 'rep_title') dictKey = 'medical_report_title';
        else if (category === 'rep_to') dictKey = 'medical_report_to';
        else if (category === 'rep_details') dictKey = 'medical_report_details';

        const terms = medicalDict[dictKey] || medicalDict[category] || [];
        const matches = terms.filter(t => t && t.toLowerCase().startsWith(currentLine.toLowerCase()) && t.toLowerCase() !== currentLine.toLowerCase());

        if (matches.length > 0 && box) {
            box.innerHTML = matches.map(m => `<div class="suggestion-item" onmousedown="event.preventDefault(); selectSuggestion('${category}', ${visitId}, '${m.replace(/'/g, "\\'")}')">${m}</div>`).join('');
            box.style.display = 'block';
        } else if (box) {
            box.style.display = 'none';
        }
    } else {
        if (saveBar) saveBar.style.display = 'none';
        if (box) box.style.display = 'none';
    }

    updateVisitFieldData(visitId, category, textarea.value);
}

function selectSuggestion(category, visitId, term) {
    const textarea = document.getElementById(category + '_' + visitId) || document.getElementById('v' + category.charAt(0).toUpperCase() + category.slice(1) + '-' + visitId);
    if (!textarea) return;

    const lines = textarea.value.split('\n');
    lines[lines.length - 1] = term;
    textarea.value = lines.join('\n') + '\n';
    autoResizeTextarea(textarea);

    const box = document.getElementById('suggestions-' + category + '-' + visitId);
    const saveBar = document.getElementById('save-bar-' + category + '-' + visitId);
    if (box) box.style.display = 'none';
    if (saveBar) saveBar.style.display = 'none';

    updateVisitFieldData(visitId, category, textarea.value);
    textarea.focus();
}

function hideSuggestions(category, visitId) {
    setTimeout(() => {
        const box = document.getElementById('suggestions-' + category + '-' + visitId);
        const bar = document.getElementById('save-bar-' + category + '-' + visitId);
        if (box) box.style.display = 'none';
        if (bar) bar.style.display = 'none';
    }, 250);
}

function saveLineToDict(event, category, visitId) {
    event.preventDefault();
    const textSpan = document.getElementById('line-text-' + category + '-' + visitId);
    if (!textSpan) return;
    const lineText = textSpan.innerText.trim();

    let dictKey = category;
    if (category === 'chiefComplaint') dictKey = 'chief_complaint';
    else if (category === 'historyPresentIllness') dictKey = 'history_present';
    else if (category === 'reviewSystems') dictKey = 'review_systems';
    else if (category === 'rep_title') dictKey = 'medical_report_title';
    else if (category === 'rep_to') dictKey = 'medical_report_to';
    else if (category === 'rep_details') dictKey = 'medical_report_details';

    if (!medicalDict[dictKey]) medicalDict[dictKey] = [];

    if (lineText && !medicalDict[dictKey].includes(lineText)) {
        medicalDict[dictKey].push(lineText);
        saveSettingsToCloudAndLocal();
        const btn = document.getElementById('btn-save-' + category + '-' + visitId);
        if (btn) {
            btn.innerText = 'Saved!';
            btn.classList.add('saved');
            setTimeout(() => {
                btn.innerText = 'Save';
                btn.classList.remove('saved');
                document.getElementById('save-bar-' + category + '-' + visitId).style.display = 'none';
            }, 1000);
        }
    }
}

function handleMhLiveInput(inputEl, inputKey) {
    autoResizeTextarea(inputEl);
    const val = inputEl.value.trim();
    const box = document.getElementById('suggestions-' + inputKey);
    const saveBar = document.getElementById('save-bar-' + inputKey);

    if (!val || val.length < 1) {
        if (box) box.style.display = 'none';
        if (saveBar) saveBar.style.display = 'none';
        return;
    }

    const lines = inputEl.value.split('\n');
    const currentLine = lines[lines.length - 1].trim();

    if (currentLine.length > 0) {
        if (saveBar) {
            saveBar.style.display = 'flex';
            const textSpan = document.getElementById('line-text-' + inputKey);
            if (textSpan) textSpan.innerText = currentLine;
        }
        const terms = medicalDict.mh_history || [];
        const matches = terms.filter(t => t && t.toLowerCase().startsWith(currentLine.toLowerCase()) && t.toLowerCase() !== currentLine.toLowerCase());

        if (matches.length > 0 && box) {
            box.innerHTML = matches.map(m =>
                `<div class="suggestion-item" onmousedown="event.preventDefault(); selectMhSuggestion('${inputKey}', '${m.replace(/'/g, "\\'")}')">${m}</div>`
            ).join('');
            box.style.display = 'block';
        } else if (box) {
            box.style.display = 'none';
        }
    } else {
        if (saveBar) saveBar.style.display = 'none';
        if (box) box.style.display = 'none';
    }
}

function selectMhSuggestion(inputKey, term) {
    const el = inputKey === 'mh_other' ? document.getElementById('mh-cd-other') : document.getElementById('mh-' + inputKey.replace('mh_', ''));
    if (!el) return;

    const lines = el.value.split('\n');
    lines[lines.length - 1] = term;
    el.value = lines.join('\n') + '\n';
    autoResizeTextarea(el);

    document.getElementById('suggestions-' + inputKey).style.display = 'none';
    document.getElementById('save-bar-' + inputKey).style.display = 'none';
    el.focus();
}

function hideMhSuggestions(inputKey) {
    setTimeout(() => {
        const box = document.getElementById('suggestions-' + inputKey);
        const bar = document.getElementById('save-bar-' + inputKey);
        if (box) box.style.display = 'none';
        if (bar) bar.style.display = 'none';
    }, 250);
}

function saveMhLineToDict(event, inputKey) {
    event.preventDefault();
    const textSpan = document.getElementById('line-text-' + inputKey);
    if (!textSpan) return;
    const lineText = textSpan.innerText.trim();
    if (lineText && !medicalDict.mh_history.includes(lineText)) {
        medicalDict.mh_history.push(lineText);
        saveSettingsToCloudAndLocal();
        const btn = document.getElementById('btn-save-' + inputKey);
        if (btn) {
            btn.innerText = 'Saved!';
            btn.classList.add('saved');
            setTimeout(() => {
                btn.innerText = 'Save';
                btn.classList.remove('saved');
                document.getElementById('save-bar-' + inputKey).style.display = 'none';
            }, 1000);
        }
    }
}

function toggleOtherInput() {
    const isChecked = document.getElementById('mh-other-check').checked;
    document.getElementById('mh-other-box').style.display = isChecked ? 'block' : 'none';
}

function updateVisitFieldData(visitId, category, value) {
    if (isSubscriptionExpired) return;
    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    if (!patient) return;
    const visit = patient.visits.find(v => Number(v.visitId) === Number(visitId));
    if (!visit) return;

    if (category === 'rep_title' || category === 'rep_to' || category === 'rep_details') {
        if (!visit.medicalReport) {
            visit.medicalReport = { title: "تقرير طبي", to: "", details: "" };
        }
        let realField = category.replace('rep_', '');
        visit.medicalReport[realField] = value;
    } else {
        visit[category] = value;
    }
    savePatientToCloudAndLocal(patient);
}

function handleLmpInput(visitId, lmpVal) {
    updateVisitFieldData(visitId, 'obsLmp', lmpVal);
    if (lmpVal) {
        let lmpDate = new Date(lmpVal);
        if (!isNaN(lmpDate.getTime())) {
            let eddDate = new Date(lmpDate.getTime() + (280 * 24 * 60 * 60 * 1000));
            let year = eddDate.getFullYear();
            let month = String(eddDate.getMonth() + 1).padStart(2, '0');
            let day = String(eddDate.getDate()).padStart(2, '0');
            let eddStr = year + '-' + month + '-' + day;

            const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
            if (patient) {
                const visit = patient.visits.find(v => Number(v.visitId) === Number(visitId));
                if (visit) {
                    visit.obsEdd = eddStr;
                    savePatientToCloudAndLocal(patient);
                    const eddInput = document.getElementById('obsEdd-' + visitId);
                    if (eddInput) eddInput.value = eddStr;
                }
            }
        }
    }
}

function updateVisitDate(visitId, newDate) {
    if (isSubscriptionExpired) return;
    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    if (!patient) return;
    const visit = patient.visits.find(v => Number(v.visitId) === Number(visitId));
    if (!visit) return;

    visit.date = newDate;
    savePatientToCloudAndLocal(patient);
}

function updateBpFields(visitId) {
    if (isSubscriptionExpired) return;
    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    if (!patient) return;
    const visit = patient.visits.find(v => Number(v.visitId) === Number(visitId));
    if (!visit) return;

    const sys = document.getElementById('vBpSys-' + visitId).value.trim();
    const dias = document.getElementById('vBpDias-' + visitId).value.trim();

    if (sys || dias) {
        visit.bp = (sys || '___') + '/' + (dias || '___') + ' mmHg';
    } else {
        visit.bp = '';
    }
    savePatientToCloudAndLocal(patient);
    updateVitalsSummaryBar(visitId);
}

function toggleVitalsAccordion(visitId) {
    const content = document.getElementById('vitalsContent-' + visitId);
    const chevron = document.getElementById('vitalsChevron-' + visitId);
    if (content) {
        if (content.style.display === 'none' || content.style.display === '') {
            content.style.display = 'block';
            if (chevron) chevron.className = 'fa-solid fa-chevron-up';
        } else {
            content.style.display = 'none';
            if (chevron) chevron.className = 'fa-solid fa-chevron-down';
        }
    }
}

function updateVitalsSummaryBar(visitId) {
    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    if (!patient) return;
    const visit = patient.visits.find(v => Number(v.visitId) === Number(visitId));
    if (!visit) return;

    const summarySpan = document.getElementById('vitalsSummaryText-' + visitId);
    if (!summarySpan) return;

    let parts = [];
    if (visit.bp) parts.push('BP: ' + visit.bp);
    if (visit.hr) parts.push('HR: ' + visit.hr + ' bpm');
    if (visit.temp) parts.push('Temp: ' + visit.temp + ' °C');
    if (visit.bmiWeight) parts.push('Wt: ' + visit.bmiWeight + ' kg');
    if (visit.bmiScore) parts.push('BMI: ' + visit.bmiScore);

    summarySpan.innerHTML = parts.length > 0 ? parts.join(' | ') : 'لا توجد قراءات مسجلة (اضغط للفتح)';
}

function handleFileUpload(input, visitId) {
    if (isSubscriptionExpired) return;
    if (input.files && input.files.length > 0) {
        const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
        if (!patient) return;
        const visit = patient.visits.find(v => Number(v.visitId) === Number(visitId));
        if (!visit) return;

        if (!visit.attachments) visit.attachments = [];

        const filesArray = Array.from(input.files);
        let processedCount = 0;

        filesArray.forEach(file => {
            const reader = new FileReader();
            reader.onload = function (e) {
                const img = new Image();
                img.src = e.target.result;
                img.onload = function () {
                    const canvas = document.createElement('canvas');
                    const ctx = canvas.getContext('2d');
                    let width = img.width;
                    let height = img.height;
                    const maxDim = 800;

                    if (width > height && width > maxDim) {
                        height = Math.round((height * maxDim) / width);
                        width = maxDim;
                    } else if (height > maxDim) {
                        width = Math.round((width * maxDim) / height);
                        height = maxDim;
                    }

                    canvas.width = width;
                    canvas.height = height;
                    ctx.drawImage(img, 0, 0, width, height);
                    const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.65);

                    visit.attachments.push({ name: file.name, dataUrl: compressedDataUrl });
                    processedCount++;

                    if (processedCount === filesArray.length) {
                        savePatientToCloudAndLocal(patient);
                        renderVisits(patient.visits, false);
                    }
                };
            };
            reader.readAsDataURL(file);
        });
    }
}

function deleteAttachment(visitId, attachmentIndex) {
    if (isSubscriptionExpired) {
        alert('التطبيق في وضع القراءة فقط.');
        return;
    }

    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    if (!patient) return;

    const visit = patient.visits.find(v => Number(v.visitId) === Number(visitId));
    if (!visit || !Array.isArray(visit.attachments)) return;

    const att = visit.attachments[attachmentIndex];
    if (!att) return;

    const attName = att.name || ('مرفق رقم ' + (attachmentIndex + 1));
    if (!confirm('⚠️ هل أنت متأكد من حذف المرفق (' + attName + ')؟')) {
        return;
    }

    visit.attachments.splice(attachmentIndex, 1);
    savePatientToCloudAndLocal(patient);
    renderVisits(patient.visits, false);
}

function previewAttachmentByIndex(el) {
    const visitId = el.getAttribute('data-visit-id');
    const index = el.getAttribute('data-attachment-index');
    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    if (!patient) return;
    const visit = patient.visits.find(v => Number(v.visitId) === Number(visitId));
    if (!visit || !visit.attachments || !visit.attachments[index]) return;

    const att = visit.attachments[index];
    viewAttachment(att.dataUrl, 'image');
}

function previewAttachmentImage(imgSrc) {
    viewAttachment(imgSrc, 'image');
}

function closeImagePreview() {
    const modal = document.getElementById('viewAttachmentModal');
    if (modal) modal.remove();
}

function openEditPatientModal() {
    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    if (!patient) return;
    document.getElementById('editPName').value = patient.name || '';
    document.getElementById('editPAge').value = patient.age || '';
    document.getElementById('editPGender').value = patient.gender || '';
    document.getElementById('editPCity').value = patient.city || '';
    document.getElementById('editPMarital').value = patient.marital || '';
    document.getElementById('editPJob').value = patient.job || '';
    document.getElementById('editPPhone').value = patient.phone || '';
    document.getElementById('editPatientModal').style.display = 'flex';
}

function closeEditPatientModal() {
    document.getElementById('editPatientModal').style.display = 'none';
}

function saveEditedPatient() {
    const name = document.getElementById('editPName').value.trim();
    const age = Number(document.getElementById('editPAge').value);
    if (!name || !age) return;

    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    if (!patient) return;

    patient.name = name;
    patient.age = age;
    patient.gender = document.getElementById('editPGender').value || 'Unspecified';
    patient.city = document.getElementById('editPCity').value || '';
    patient.marital = document.getElementById('editPMarital').value || 'Single';
    patient.job = document.getElementById('editPJob').value || 'Unspecified';
    patient.phone = document.getElementById('editPPhone').value || 'N/A';

    savePatientToCloudAndLocal(patient);
    closeEditPatientModal();
    document.getElementById('recPatientName').innerText = patient.name;
    document.getElementById('recPatientMeta').innerHTML = 'Age: ' + patient.age + ' | Gender: ' + patient.gender + (patient.city ? ' | المحافظة: ' + patient.city : '') + ' | Marital: ' + patient.marital + ' | Job: ' + patient.job + ' | Phone: ' + patient.phone;
}

function confirmDeletePatientRecord() {
    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    if (!patient) return;

    if (confirm('⚠️ هل أنت متأكد من رغبتك في حذف ملف المريض (' + patient.name + ')؟ سيتم نقله إلى سلة المحذوفات.')) {
        const idx = patients.findIndex(p => Number(p.id) === Number(currentPatientId));
        if (idx !== -1) {
            const removedPatient = patients.splice(idx, 1)[0];
            trashBin.unshift({ type: 'patient', deletedAt: new Date().toLocaleString(), data: removedPatient });

            const ownerUid = getActiveRxOwnerUid();
            if (ownerUid && ownerUid !== 'guest') {
                localStorage.setItem('clinic_trash_' + ownerUid, JSON.stringify(trashBin));
            }
            saveTrashToCloudAndLocal();
            deletePatientFromCloudAndLocal(removedPatient.id);
        }

        sessionStorage.removeItem('current_patient_id');
        currentPatientId = null;
        openPatientsArchive();
    }
}

function confirmDeleteVisit(visitId) {
    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    if (!patient || patient.visits.length <= 1) {
        alert('لا يمكن حذف المراجعة الوحيدة للمريض، يجب أن يبقى سجل واحد على الأقل.');
        return;
    }

    if (confirm('⚠️ هل أنت متأكد من حذف هذه المراجعة؟ سيتم نقلها إلى سلة المحذوفات.')) {
        const vIndex = patient.visits.findIndex(v => Number(v.visitId) === Number(visitId));
        if (vIndex !== -1) {
            const removedVisit = patient.visits.splice(vIndex, 1)[0];
            trashBin.unshift({ type: 'visit', patientId: patient.id, patientName: patient.name, deletedAt: new Date().toLocaleString(), data: removedVisit });

            saveTrashToCloudAndLocal();
            savePatientToCloudAndLocal(patient);
            renderVisits(patient.visits, false);
        }
    }
}

function openTrashBin() {
    navigateTo('trashScreen', 'Trash Bin', 'Recover deleted items');
    renderTrashItems();
}

function renderTrashItems() {
    const container = document.getElementById('trashItemsContainer');
    container.innerHTML = trashBin.length === 0
        ? '<p style="text-align:center; color:#64748b;">سلة المحذوفات فارغة.</p>'
        : trashBin.map((item, index) =>
            '<div class="trash-card" style="display:flex; justify-content:space-between; align-items:center; background:#f8fafc; border:1px solid #cbd5e1; padding:10px 14px; border-radius:10px; margin-bottom:8px;">' +
            '<div><h4 style="margin:0; font-size:0.9rem; color:#0f172a;">' + (item.type === 'patient' ? 'مريض: ' + (item.data.name || '') : 'مراجعة للمريض: ' + item.patientName) + '</h4>' +
            '<span style="font-size:0.75rem; color:#64748b;">تاريخ الحذف: ' + item.deletedAt + '</span></div>' +
            '<button class="btn-restore" onclick="restoreTrashItem(' + index + ')" style="background:#0d9488; color:#fff; border:none; border-radius:6px; padding:6px 12px; font-size:0.8rem; font-weight:700; cursor:pointer;">استعادة</button>' +
            '</div>'
        ).join('');
}

function restoreTrashItem(index) {
    if (confirm('هل تريد بالتأكيد استعادة هذا العنصر؟')) {
        const item = trashBin.splice(index, 1)[0];
        if (item.type === 'patient') {
            patients.unshift(item.data);
            savePatientToCloudAndLocal(item.data);
        } else {
            const patient = patients.find(p => Number(p.id) === Number(item.patientId));
            if (patient) {
                patient.visits.unshift(item.data);
                savePatientToCloudAndLocal(patient);
            } else {
                alert('عذراً، لم يعد ملف المريض الرئيسي موجوداً. يرجى استعادة ملف المريض أولاً.');
                trashBin.unshift(item);
            }
        }
        saveTrashToCloudAndLocal();
        renderTrashItems();
        alert('تمت الاستعادة بنجاح!');
    }
}

function confirmEmptyTrash() {
    if (confirm('هل أنت متأكد من تفريغ سلة المحذوفات نهائياً؟')) {
        trashBin = [];
        saveTrashToCloudAndLocal();
        renderTrashItems();
    }
}

function openMedHistoryModal(visitId) {
    currentVisitIdForModal = visitId;
    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    if (!patient) return;
    const visit = patient.visits.find(v => Number(v.visitId) === Number(visitId));
    if (!visit) return;

    if (!visit.medHistory) {
        visit.medHistory = { conditions: [], otherCondition: '', admission: '', surgery: '', family: '', allergy: '', chronicDrugs: '', smoking: 'Non-smoker', alcohol: 'Non-drinker', notes: '' };
    }

    const mh = visit.medHistory;
    const checkboxes = document.querySelectorAll('.mh-cd');
    checkboxes.forEach(cb => {
        cb.checked = mh.conditions && mh.conditions.includes(cb.value);
    });

    document.getElementById('mh-other-check').checked = !!mh.otherCondition;
    document.getElementById('mh-cd-other').value = mh.otherCondition || '';
    document.getElementById('mh-other-box').style.display = mh.otherCondition ? 'block' : 'none';

    document.getElementById('mh-prev-admission').value = mh.admission || '';
    document.getElementById('mh-past-surgery').value = mh.surgery || '';
    document.getElementById('mh-family-history').value = mh.family || '';
    document.getElementById('mh-drug-allergy').value = mh.allergy || '';
    document.getElementById('mh-chronic-drugs').value = mh.chronicDrugs || '';
    document.getElementById('mh-smoking').value = mh.smoking || 'Non-smoker';
    document.getElementById('mh-alcohol').value = mh.alcohol || 'Non-drinker';
    document.getElementById('mh-notes').value = mh.notes || '';

    applyCompactMedicalHistoryLayout();

    const modal = document.getElementById('medHistoryModal');
    if (modal) modal.style.display = 'flex';
}

function closeMedHistoryModal() {
    if (!isSubscriptionExpired && currentVisitIdForModal && currentPatientId) {
        const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
        if (patient) {
            const visit = patient.visits.find(v => Number(v.visitId) === Number(currentVisitIdForModal));
            if (visit) {
                const conditions = [];
                document.querySelectorAll('.mh-cd:checked').forEach(cb => conditions.push(cb.value));

                visit.medHistory = {
                    conditions: conditions,
                    otherCondition: document.getElementById('mh-other-check').checked ? document.getElementById('mh-cd-other').value : '',
                    admission: document.getElementById('mh-prev-admission').value,
                    surgery: document.getElementById('mh-past-surgery').value,
                    family: document.getElementById('mh-family-history').value,
                    allergy: document.getElementById('mh-drug-allergy').value,
                    chronicDrugs: document.getElementById('mh-chronic-drugs').value,
                    smoking: document.getElementById('mh-smoking').value,
                    alcohol: document.getElementById('mh-alcohol').value,
                    notes: document.getElementById('mh-notes').value
                };

                savePatientToCloudAndLocal(patient);
                renderVisits(patient.visits, false);
            }
        }
    }
    const modal = document.getElementById('medHistoryModal');
    if (modal) modal.style.display = 'none';
}

function formatTreatmentForPrintOrView(rawText) {
    if (!rawText) return 'No medications prescribed.';

    let lines = rawText.split('\n').filter(line => line.trim() !== '');

    let htmlOutput = `<div class="rx-rx-title" style="color: #b91c1c; font-family: 'Playfair Display', serif; font-weight: 900; font-size: 1.4rem; margin-bottom: 6px; text-align: left; direction: ltr;">Rx</div>`;
    htmlOutput += `<div class="rx-treatment-list" style="text-align: left; direction: ltr;">`;

    let counter = 1;
    lines.forEach(line => {
        let cleanLine = line.replace(/^\d+[\.\-\)]\s*/, '').trim();
        if (cleanLine) {
            htmlOutput += `<div style="margin-bottom: 4px; font-weight: 700; color: #000000; font-size: 1.05rem;">${counter}. ${cleanLine}</div>`;
            counter++;
        }
    });

    htmlOutput += `</div>`;
    return htmlOutput;
}

function openRxModal(visitId) {
    const ownerUid = getActiveRxOwnerUid();
    currentVisitIdForModal = visitId;
    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    if (!patient) return;
    const visit = patient.visits.find(v => Number(v.visitId) === Number(visitId));
    if (!visit) return;

    document.getElementById('rxDragPatientDetailsText').innerText = 'Name: ' + patient.name + ' | Age: ' + patient.age + ' | ' + (patient.gender || '');
    document.getElementById('rxDragDateText').innerText = visit.date || getTodayFormatted();

    const bpVal = visit.bp ? 'BP: ' + visit.bp : 'BP: _____ / _____ mmHg';
    const hrVal = visit.hr ? 'HR: ' + visit.hr + ' bpm' : 'HR: _____ bpm';
    const tempVal = visit.temp ? 'Temp: ' + visit.temp + ' °C' : 'Temp: _____ °C';
    const bmiVal = visit.bmiScore ? 'BMI: ' + visit.bmiScore : 'BMI: _____';

    document.getElementById('rxDragVitalsText').innerText = bpVal + ' | ' + hrVal + ' | ' + tempVal + ' | ' + bmiVal;

    const treatmentEl = document.getElementById('rxDragTreatmentText');
    if (treatmentEl) {
        treatmentEl.innerHTML = formatTreatmentForPrintOrView(visit.drugs);
    }

    const container = document.getElementById('rxCanvasContainer');
    const oldImg = container.querySelector('.rx-bg-img');
    if (oldImg) oldImg.remove();

    const savedRxImg = localStorage.getItem(getRxImageStorageKey(ownerUid)) || currentDoctorRxImage || '';
    if (savedRxImg) {
        const img = document.createElement('img');
        img.src = savedRxImg;
        img.className = 'rx-bg-img';
        container.insertBefore(img, container.firstChild);
    }

    loadSavedRxLayout();
    document.getElementById('rxModal').style.display = 'flex';
}

function closeRxModal() {
    document.getElementById('rxModal').style.display = 'none';
}

function printPrescriptionOnly(visitId) {
    openRxModal(visitId);
}

function toggleRxConfigMode() {
    isConfigMode = !isConfigMode;
    document.querySelectorAll('#rxModal .draggable-box').forEach(box => {
        if (isConfigMode) box.classList.add('config-mode');
        else box.classList.remove('config-mode');
    });
    updateConfigModeUI();
}

function updateConfigModeUI() {
    const hint = document.getElementById('rxModeHint');
    const saveBtn = document.getElementById('rxSaveLayoutBtn');
    if (isConfigMode) {
        if (hint) hint.innerText = 'Config mode active';
        if (saveBtn) saveBtn.style.display = 'block';
    } else {
        if (hint) hint.innerText = '';
        if (saveBtn) saveBtn.style.display = 'none';
    }
}

function changeBoxFontSize(boxType, delta) {
    const map = {
        patientDetails: 'rxDragPatientDetailsText',
        date: 'rxDragDateText',
        vitals: 'rxDragVitalsText',
        treatment: 'rxDragTreatmentText'
    };
    const el = document.getElementById(map[boxType]);
    if (!el) return;
    const currentSize = parseFloat(window.getComputedStyle(el).fontSize);
    el.style.fontSize = (currentSize + delta) + 'px';
}

function setRxPaperSize(size) {
    const ownerUid = getActiveRxOwnerUid();
    const container = document.getElementById('rxCanvasContainer');
    if (!container) return;
    container.classList.remove('size-a4', 'size-a5');
    container.classList.add('size-' + size);
    localStorage.setItem(getRxPaperSizeStorageKey(ownerUid), size);
}

function getRxDeviceStorageKey() {
    return getRxLayoutStorageKey(getActiveRxOwnerUid(), true);
}

function saveRxLayoutPositions() {
    const ownerUid = getActiveRxOwnerUid();
    isConfigMode = false;
    document.querySelectorAll('#rxModal .draggable-box').forEach(b => b.classList.remove('config-mode'));
    updateConfigModeUI();

    const container = document.getElementById('rxCanvasContainer');
    const cWidth = container ? container.clientWidth : 1;
    const cHeight = container ? container.clientHeight : 1;

    const rxLayoutData = {};
    document.querySelectorAll('#rxModal .draggable-box').forEach(box => {
        const leftPct = (box.offsetLeft / cWidth) * 100;
        const topPct = (box.offsetTop / cHeight) * 100;
        const widthPct = (box.offsetWidth / cWidth) * 100;

        rxLayoutData[box.id] = {
            top: topPct + '%',
            left: leftPct + '%',
            width: widthPct + '%',
            fontSize: box.querySelector('.rx-patient-details-text, .rx-date-text, .rx-vitals-text, .rx-treatment-text') ? window.getComputedStyle(box.querySelector('.rx-patient-details-text, .rx-date-text, .rx-vitals-text, .rx-treatment-text')).fontSize : '1rem'
        };
    });

    saveRxLayoutForOwner(ownerUid, rxLayoutData);

    if (typeof saveSettingsToCloudAndLocal === 'function') {
        saveSettingsToCloudAndLocal();
    }

    alert('تم حفظ أماكن وأحجام الروشتة بنجاح!');
}

function loadSavedRxLayout() {
    const ownerUid = getActiveRxOwnerUid();
    const savedLayout = getRxLayoutForOwner(ownerUid);
    for (const [boxId, data] of Object.entries(savedLayout)) {
        const box = document.getElementById(boxId);
        if (box && data) {
            if (data.top) box.style.top = data.top;
            if (data.left) box.style.left = data.left;
            if (data.width) box.style.width = data.width;
            if (data.fontSize) {
                const textEl = box.querySelector('.rx-patient-details-text, .rx-date-text, .rx-vitals-text, .rx-treatment-text');
                if (textEl) textEl.style.fontSize = data.fontSize;
            }
        }
    }
    const savedSize = localStorage.getItem(getRxPaperSizeStorageKey(ownerUid)) || 'a4';
    setRxPaperSize(savedSize);
}

function injectPrintStyle(type = 'rx') {
    const width = window.innerWidth;
    let deviceType = 'desktop';

    if (width <= 768) {
        deviceType = 'mobile';
    } else if (width > 768 && width <= 1024) {
        deviceType = 'tablet';
    }

    const styleFileName = `print-${type}-${deviceType}.css`;

    let oldLink = document.getElementById('activePrintStyle');
    if (oldLink) oldLink.remove();

    const link = document.createElement('link');
    link.id = 'activePrintStyle';
    link.rel = 'stylesheet';
    link.href = styleFileName;
    document.head.appendChild(link);
}

function printPrescriptionDirectly() {
    const ownerUid = getActiveRxOwnerUid();
    const isMobile = window.innerWidth <= 768;

    if (isMobile) {
        isConfigMode = false;
        document.querySelectorAll('#rxModal .draggable-box').forEach(b => b.classList.remove('config-mode'));
        updateConfigModeUI();

        const container = document.getElementById('rxCanvasContainer');
        if (!container) return;

        let bgImg = container.querySelector('.rx-bg-img');
        let savedRxImg = localStorage.getItem(getRxImageStorageKey(ownerUid)) || currentDoctorRxImage || '';

        if (!bgImg && savedRxImg) {
            bgImg = document.createElement('img');
            bgImg.src = savedRxImg;
            bgImg.className = 'rx-bg-img';
            container.insertBefore(bgImg, container.firstChild);
        } else if (bgImg && savedRxImg) {
            bgImg.src = savedRxImg;
            bgImg.style.display = 'block';
        }

        const controls = container.querySelectorAll('.box-font-controls');
        controls.forEach(c => c.style.display = 'none');

        const reportModal = document.getElementById('medicalReportModal');
        let reportWasOpen = false;
        if (reportModal && (reportModal.style.display === 'flex' || window.getComputedStyle(reportModal).display === 'flex')) {
            reportModal.style.display = 'none';
            reportWasOpen = true;
        }

        html2canvas(container, { scale: 2, useCORS: true }).then(canvas => {
            const imgData = canvas.toDataURL('image/jpeg', 0.90);

            const printWindow = window.open('', '_blank');
            printWindow.document.write(`
                <html>
                    <head>
                        <title>Print Prescription</title>
                        <style>
                            body, html { margin: 0; padding: 0; width: 100%; height: 100%; background: #fff; display: flex; justify-content: center; align-items: center; }
                            img { width: 100%; height: auto; max-height: 100vh; object-fit: contain; }
                            @page { size: auto; margin: 0; }
                        </style>
                    </head>
                    <body>
                        <img src="${imgData}" onload="window.print(); window.close();" />
                    </body>
                </html>
            `);
            printWindow.document.close();

            controls.forEach(c => c.style.display = '');
            if (reportWasOpen && reportModal) {
                reportModal.style.display = 'flex';
            }
        }).catch(err => {
            console.error("Mobile print canvas error:", err);
            alert("تعذر إنشاء صورة الطباعة للموبايل.");
            controls.forEach(c => c.style.display = '');
        });

    } else {
        injectPrintStyle('rx');

        isConfigMode = false;
        document.querySelectorAll('#rxModal .draggable-box').forEach(b => b.classList.remove('config-mode'));
        updateConfigModeUI();

        const container = document.getElementById('rxCanvasContainer');
        if (!container) return;

        let bgImg = container.querySelector('.rx-bg-img');
        let savedRxImg = localStorage.getItem(getRxImageStorageKey(ownerUid)) || currentDoctorRxImage || '';

        if (!bgImg && savedRxImg) {
            bgImg = document.createElement('img');
            bgImg.src = savedRxImg;
            bgImg.className = 'rx-bg-img';
            container.insertBefore(bgImg, container.firstChild);
        } else if (bgImg && savedRxImg) {
            bgImg.src = savedRxImg;
            bgImg.style.display = 'block';
        }

        const controls = container.querySelectorAll('.box-font-controls');
        controls.forEach(c => c.style.display = 'none');

        document.body.classList.add('is-printing-rx-only');
        document.body.classList.remove('is-printing-report-only');

        const reportModal = document.getElementById('medicalReportModal');
        let reportWasOpen = false;
        if (reportModal && (reportModal.style.display === 'flex' || window.getComputedStyle(reportModal).display === 'flex')) {
            reportModal.style.display = 'none';
            reportWasOpen = true;
        }

        setTimeout(() => {
            window.print();
        }, 400);

        setTimeout(() => {
            document.body.classList.remove('is-printing-rx-only');
            controls.forEach(c => c.style.display = '');
            if (reportWasOpen && reportModal) {
                reportModal.style.display = 'flex';
            }
        }, 1500);
    }
}

function printMedicalReportDirectly() {
    injectPrintStyle('report');

    if (repConfigModeActive) {
        toggleRepConfigMode();
    }
    const container = document.getElementById('repCanvasContainer');
    const controls = container ? container.querySelectorAll('.box-font-controls') : [];
    controls.forEach(c => c.style.display = 'none');

    document.body.classList.add('is-printing-report-only');
    document.body.classList.remove('is-printing-rx-only');

    const rxModal = document.getElementById('rxModal');
    let rxWasOpen = false;
    if (rxModal && (rxModal.style.display === 'flex' || window.getComputedStyle(rxModal).display === 'flex')) {
        rxModal.style.display = 'none';
        rxWasOpen = true;
    }

    if (container && currentVisitIdForModal && currentPatientId) {
        html2canvas(container, { scale: 2, useCORS: true }).then(canvas => {
            const reportDataUrl = canvas.toDataURL('image/jpeg', 0.85);
            const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
            if (patient) {
                const visit = patient.visits.find(v => Number(v.visitId) === Number(currentVisitIdForModal));
                if (visit) {
                    if (!visit.attachments) visit.attachments = [];
                    const titleVal = (visit.medicalReport && visit.medicalReport.title) ? visit.medicalReport.title : "تقرير طبي";
                    visit.attachments.unshift({
                        name: titleVal + "_" + getTodayFormatted() + ".jpg",
                        dataUrl: reportDataUrl
                    });
                    savePatientToCloudAndLocal(patient);
                    renderVisits(patient.visits, false);
                }
            }
        }).catch(err => {
            console.log("Auto-save report attachment error:", err);
        });
    }

    setTimeout(() => {
        window.print();
    }, 400);

    setTimeout(() => {
        document.body.classList.remove('is-printing-report-only');
        controls.forEach(c => c.style.display = '');
        if (rxWasOpen && rxModal) {
            rxModal.style.display = 'flex';
        }
    }, 1500);
}

function openPrescriptionPDF() {
    isConfigMode = false;
    document.querySelectorAll('#rxModal .draggable-box').forEach(b => b.classList.remove('config-mode'));
    updateConfigModeUI();

    const container = document.getElementById('rxCanvasContainer');
    const controls = container.querySelectorAll('.box-font-controls');
    controls.forEach(c => c.style.display = 'none');

    html2canvas(container, { scale: 2, useCORS: true }).then(canvas => {
        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF('portrait', 'mm', 'a4');
        const imgWidth = 210;
        const imgHeight = (canvas.height * imgWidth) / canvas.width;
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, imgWidth, imgHeight);
        pdf.save('Prescription_' + Date.now() + '.pdf');
        controls.forEach(c => c.style.display = '');
    });
}

function initDraggableElements() {
    let activeBox = null;
    let startX = 0, startY = 0, initialLeftPct = 0, initialTopPct = 0;
    const container = document.getElementById('rxCanvasContainer');
    if (!container) return;

    document.querySelectorAll('#rxModal .draggable-box').forEach(box => {
        box.style.touchAction = 'none';

        box.addEventListener('pointerdown', e => {
            if (!isConfigMode || e.target.tagName === 'BUTTON' || e.target.closest('button')) return;
            activeBox = box;
            startX = e.clientX;
            startY = e.clientY;

            const cWidth = container.clientWidth;
            const cHeight = container.clientHeight;

            initialLeftPct = (box.offsetLeft / cWidth) * 100;
            initialTopPct = (box.offsetTop / cHeight) * 100;

            box.setPointerCapture(e.pointerId);
            e.stopPropagation();
        });

        box.addEventListener('pointermove', e => {
            if (!activeBox || activeBox !== box) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;

            const cWidth = container.clientWidth;
            const cHeight = container.clientHeight;

            let newLeftPct = initialLeftPct + (dx / cWidth) * 100;
            let newTopPct = initialTopPct + (dy / cHeight) * 100;

            box.style.left = newLeftPct + '%';
            box.style.top = newTopPct + '%';
        });

        box.addEventListener('pointerup', e => {
            if (activeBox === box) {
                activeBox = null;
                if (box.hasPointerCapture(e.pointerId)) {
                    box.releasePointerCapture(e.pointerId);
                }
            }
        });

        box.addEventListener('touchstart', (e) => {
            if (!isConfigMode || e.target.tagName === 'BUTTON' || e.target.closest('button')) return;
            if (e.touches.length === 1 && container) {
                activeBox = box;
                startX = e.touches[0].clientX;
                startY = e.touches[0].clientY;
                const cWidth = container.clientWidth;
                const cHeight = container.clientHeight;
                initialLeftPct = (box.offsetLeft / cWidth) * 100;
                initialTopPct = (box.offsetTop / cHeight) * 100;
                e.stopPropagation();
            }
        }, { passive: true });

        box.addEventListener('touchmove', (e) => {
            if (!activeBox || activeBox !== box || !container) return;
            if (e.touches.length === 1) {
                let dx = e.touches[0].clientX - startX;
                let dy = e.touches[0].clientY - startY;
                const cWidth = container.clientWidth;
                const cHeight = container.clientHeight;
                let newLeftPct = initialLeftPct + (dx / cWidth) * 100;
                let newTopPct = initialTopPct + (dy / cHeight) * 100;
                box.style.left = newLeftPct + '%';
                box.style.top = newTopPct + '%';
                e.preventDefault();
            }
        }, { passive: false });

        box.addEventListener('touchend', (e) => {
            if (activeBox === box) {
                activeBox = null;
            }
        });
    });
}

let repConfigModeActive = false;
let repFontSizes = { patient: 14, title: 16, to: 15, details: 15 };

function getReportDeviceStorageKey() {
    const ownerUid = getActiveRxOwnerUid();
    const width = window.innerWidth;
    if (width <= 768) {
        return `clinic_rep_layout_${ownerUid}_mobile`;
    } else if (width > 768 && width <= 1024) {
        return `clinic_rep_layout_${ownerUid}_tablet`;
    } else {
        return `clinic_rep_layout_${ownerUid}_desktop`;
    }
}

function toggleMedicalReportInputs(visitId) {
    const container = document.getElementById(`repContainer_${visitId}`);
    const chevron = document.getElementById(`repChevron_${visitId}`);
    if (container) {
        if (container.style.display === 'none') {
            container.style.display = 'block';
            if (chevron) chevron.className = 'fa-solid fa-chevron-up';
        } else {
            container.style.display = 'none';
            if (chevron) chevron.className = 'fa-solid fa-chevron-down';
        }
    }
}

function updateReportFieldData(visitId, fieldName, value) {
    if (isSubscriptionExpired) return;
    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    if (!patient) return;
    const visit = patient.visits.find(v => Number(v.visitId) === Number(visitId));
    if (!visit) return;

    if (!visit.medicalReport) {
        visit.medicalReport = { title: "تقرير طبي", to: "", details: "" };
    }
    visit.medicalReport[fieldName] = value;
    savePatientToCloudAndLocal(patient);
}

function openMedicalReportModal(visitId) {
    const ownerUid = getActiveRxOwnerUid();
    currentVisitIdForModal = visitId;
    const modal = document.getElementById('medicalReportModal');
    if (!modal) return;
    modal.style.display = 'flex';

    let savedRxImg = localStorage.getItem(getRxImageStorageKey(ownerUid)) || currentDoctorRxImage || '';
    const container = document.getElementById('repCanvasContainer');
    if (container) {
        let bgImg = container.querySelector('.rep-bg-img');
        if (!bgImg) {
            bgImg = document.createElement('img');
            bgImg.className = 'rep-bg-img';
            bgImg.style.cssText = 'position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: contain; z-index: 1; pointer-events: none; opacity: 1;';
            container.insertBefore(bgImg, container.firstChild);
        }
        if (savedRxImg) {
            bgImg.src = savedRxImg;
            bgImg.style.display = 'block';
        } else {
            bgImg.style.display = 'none';
        }
    }

    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    const visit = patient ? patient.visits.find(v => Number(v.visitId) === Number(visitId)) : null;

    let pName = patient ? patient.name : 'مريض';
    let pAge = patient ? patient.age : '';
    let pGender = patient ? (patient.gender || '') : '';
    let pCity = patient && patient.city ? ' | المحافظة: ' + patient.city : '';
    let visitDate = visit ? (visit.date || getTodayFormatted()) : getTodayFormatted();

    let patDetailsStr = "الاسم: " + pName + " | العمر: " + pAge + " | الجنس: " + pGender + pCity + " | التاريخ: " + visitDate;
    const repPatText = document.getElementById('repPatientText');
    if (repPatText) repPatText.textContent = patDetailsStr;

    const repData = (visit && visit.medicalReport) ? visit.medicalReport : {};

    let titleVal = repData.title || (document.getElementById('rep_title_' + visitId) ? document.getElementById('rep_title_' + visitId).value : "تقرير طبي");
    let toVal = repData.to || (document.getElementById('rep_to_' + visitId) ? document.getElementById('rep_to_' + visitId).value : "");
    let detailsVal = repData.details || (document.getElementById('rep_details_' + visitId) ? document.getElementById('rep_details_' + visitId).value : "");

    if (document.getElementById('rep_title_' + visitId)) document.getElementById('rep_title_' + visitId).value = titleVal;
    if (document.getElementById('rep_to_' + visitId)) document.getElementById('rep_to_' + visitId).value = toVal;
    if (document.getElementById('rep_details_' + visitId)) document.getElementById('rep_details_' + visitId).value = detailsVal;

    const repTitleText = document.getElementById('repTitleText');
    const repToText = document.getElementById('repToText');
    const repDetailsText = document.getElementById('repDetailsText');

    if (repTitleText) repTitleText.textContent = titleVal || "تقرير طبي";
    if (repToText) repToText.textContent = toVal ? "إلى: " + toVal : "";

    if (repDetailsText) {
        repDetailsText.textContent = detailsVal;
        repDetailsText.style.whiteSpace = 'pre-wrap';
        repDetailsText.style.wordBreak = 'break-word';
        repDetailsText.style.fontFamily = "'Cairo', 'Tajawal', sans-serif";
        repDetailsText.style.lineHeight = '1.6';
    }

    loadRepLayoutPositions();
    setTimeout(loadRepLayoutPositions, 50);
    setTimeout(loadRepLayoutPositions, 150);
}

function closeMedicalReportModal() {
    const modal = document.getElementById('medicalReportModal');
    if (modal) modal.style.display = 'none';
}

function toggleRepConfigMode() {
    repConfigModeActive = !repConfigModeActive;
    const boxes = ['repDragBoxPatient', 'repDragBoxTitle', 'repDragBoxTo', 'repDragBoxDetails'];
    boxes.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            if (repConfigModeActive) el.classList.add('config-mode');
            else el.classList.remove('config-mode');
        }
    });

    const saveBtn = document.getElementById('repSaveLayoutBtn');
    if (saveBtn) {
        saveBtn.style.display = repConfigModeActive ? 'block' : 'none';
    }

    const toggleBtn = document.getElementById('repConfigToggleBtn');
    if (toggleBtn) {
        toggleBtn.style.background = repConfigModeActive ? '#0d9488' : '#f0fdfa';
        toggleBtn.style.color = repConfigModeActive ? '#ffffff' : '#0d9488';
    }
}

function changeRepBoxFontSize(boxKey, delta) {
    repFontSizes[boxKey] = Math.max(10, Math.min(30, (repFontSizes[boxKey] || 14) + delta));
    let targetId = '';
    if (boxKey === 'patient') targetId = 'repPatientText';
    else if (boxKey === 'title') targetId = 'repTitleText';
    else if (boxKey === 'to') targetId = 'repToText';
    else if (boxKey === 'details') targetId = 'repDetailsText';

    const el = document.getElementById(targetId);
    if (el) {
        el.style.fontSize = repFontSizes[boxKey] + 'px';
        if (boxKey === 'details') {
            el.style.whiteSpace = 'pre-wrap';
            el.style.wordBreak = 'break-word';
            el.style.fontFamily = "'Cairo', 'Tajawal', sans-serif";
        }
    }
}

function saveRepLayoutPositions() {
    const ownerUid = getActiveRxOwnerUid();
    let positions = {};
    const container = document.getElementById('repCanvasContainer');
    const cWidth = container ? container.clientWidth : 1;
    const cHeight = container ? container.clientHeight : 1;

    const boxes = ['repDragBoxPatient', 'repDragBoxTitle', 'repDragBoxTo', 'repDragBoxDetails'];
    boxes.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            const leftPx = el.offsetLeft;
            const topPx = el.offsetTop;
            const widthPx = el.offsetWidth;

            positions[id] = {
                top: ((topPx / cHeight) * 100) + '%',
                left: ((leftPx / cWidth) * 100) + '%',
                width: ((widthPx / cWidth) * 100) + '%'
            };
        }
    });
    positions.fontSizes = repFontSizes;

    const storageKey = getReportDeviceStorageKey();
    const fallbackUidKey = `clinic_rep_layout_${ownerUid}`;
    const jsonStr = JSON.stringify(positions);

    localStorage.setItem(storageKey, jsonStr);
    localStorage.setItem(fallbackUidKey, jsonStr);

    if (typeof saveSettingsToCloudAndLocal === 'function') {
        saveSettingsToCloudAndLocal();
    }

    loadRepLayoutPositions();
    alert('✨ تم حفظ أماكن وترتيب التقرير الطبي بنجاح وثبيتها نهائياً!');

    if (repConfigModeActive) {
        toggleRepConfigMode();
    }
}

function loadRepLayoutPositions() {
    const ownerUid = getActiveRxOwnerUid();
    const storageKey = getReportDeviceStorageKey();
    const fallbackUidKey = `clinic_rep_layout_${ownerUid}`;
    let saved = localStorage.getItem(storageKey) || localStorage.getItem(fallbackUidKey);

    if (saved) {
        try {
            let data = JSON.parse(saved);
            const boxes = ['repDragBoxPatient', 'repDragBoxTitle', 'repDragBoxTo', 'repDragBoxDetails'];
            boxes.forEach(id => {
                const el = document.getElementById(id);
                if (el && data[id]) {
                    if (data[id].top) el.style.top = data[id].top;
                    if (data[id].left) el.style.left = data[id].left;
                    if (data[id].width) {
                        el.style.width = data[id].width;
                        el.style.maxWidth = '100%';
                    }
                }
            });
            if (data.fontSizes) {
                repFontSizes = data.fontSizes;
            }

            if (document.getElementById('repPatientText')) document.getElementById('repPatientText').style.fontSize = (repFontSizes.patient || 14) + 'px';
            if (document.getElementById('repTitleText')) document.getElementById('repTitleText').style.fontSize = (repFontSizes.title || 16) + 'px';
            if (document.getElementById('repToText')) document.getElementById('repToText').style.fontSize = (repFontSizes.to || 15) + 'px';

            const detailsEl = document.getElementById('repDetailsText');
            if (detailsEl) {
                detailsEl.style.fontSize = (repFontSizes.details || 15) + 'px';
                detailsEl.style.whiteSpace = 'pre-wrap';
                detailsEl.style.wordBreak = 'break-word';
                detailsEl.style.fontFamily = "'Cairo', 'Tajawal', sans-serif";
                detailsEl.style.lineHeight = '1.6';
            }
        } catch (e) {
            console.log("Error loading rep layout:", e);
        }
    }
}

function printMedicalReportOnly(visitId) {
    openMedicalReportModal(visitId);
    setTimeout(() => {
        printMedicalReportDirectly();
    }, 400);
}

function autoSaveMedicalRecord() {}

function showMainMenu() {
    const customBrandName = localStorage.getItem('clinic_custom_brand_name') || "نظام عيادة ماستر";
    navigateTo('mainScreen', customBrandName, translations[currentLang].headerSub);
}

function openPatientsArchive() {
    navigateTo('archiveScreen', translations[currentLang].archive, 'Search & records');

    const savedSort = localStorage.getItem('clinic_archive_sort');
    const sortEl = document.getElementById('filterSort');
    if (sortEl && savedSort) {
        sortEl.value = savedSort;
    }

    filterPatients();
}

function openDictionaryManager() {
    navigateTo('dictScreen', 'Dictionary Manager', 'Manage terms');
    renderDictTerms();
}

function renderDictTerms() {
    const catSelect = document.getElementById('dictCategorySelect');
    const cat = catSelect ? catSelect.value : 'drugs';

    let dictKey = cat;
    if (cat === 'chiefComplaint') dictKey = 'chief_complaint';
    else if (cat === 'historyPresentIllness') dictKey = 'history_present';
    else if (cat === 'reviewSystems') dictKey = 'review_systems';
    else if (cat === 'rep_title') dictKey = 'medical_report_title';
    else if (cat === 'rep_to') dictKey = 'medical_report_to';
    else if (cat === 'rep_details') dictKey = 'medical_report_details';

    if (!medicalDict[dictKey]) {
        medicalDict[dictKey] = [];
    }

    const terms = medicalDict[dictKey];
    const container = document.getElementById('dictItemsList');
    if (!container) return;

    container.innerHTML = terms.length === 0
        ? '<p style="text-align:center; color:#64748b;">No terms in this category.</p>'
        : terms.map((term, index) =>
            '<div style="display:flex; justify-content:space-between; align-items:center; background:#f8fafc; border:1px solid #cbd5e1; padding:8px 12px; border-radius:8px; margin-bottom:6px;">' +
            '<span style="font-size:0.85rem; font-weight:600; color:#0f172a;">' + term + '</span>' +
            '<div style="display:flex; gap:4px;">' +
            '<button onclick="editDictTerm(\'' + cat + '\', ' + index + ')" style="background:#e0f2fe; color:#0369a1; border:none; border-radius:6px; padding:4px 8px; font-size:0.72rem; cursor:pointer; font-weight:700;"><i class="fa-solid fa-pen"></i> تعديل</button>' +
            '<button onclick="removeDictTerm(\'' + cat + '\', ' + index + ')" style="background:#fee2e2; color:#ef4444; border:none; border-radius:6px; padding:4px 8px; font-size:0.72rem; cursor:pointer; font-weight:700;"><i class="fa-solid fa-trash"></i> حذف</button>' +
            '</div></div>'
        ).join('') +
        '<div style="display:flex; gap:8px; margin-top:12px;">' +
        '<div class="input-wrapper" style="flex:1;"><input type="text" id="newDictTermInput" placeholder="Add new term..."></div>' +
        '<button class="btn-main" onclick="addNewDictTerm(\'' + cat + '\')" style="width:auto; padding:0 16px;">Add</button>' +
        '</div>';
}

function editDictTerm(category, index) {
    let dictKey = category;
    if (category === 'chiefComplaint') dictKey = 'chief_complaint';
    else if (category === 'historyPresentIllness') dictKey = 'history_present';
    else if (category === 'reviewSystems') dictKey = 'review_systems';
    else if (category === 'rep_title') dictKey = 'medical_report_title';
    else if (category === 'rep_to') dictKey = 'medical_report_to';
    else if (category === 'rep_details') dictKey = 'medical_report_details';

    const terms = medicalDict[dictKey] || [];
    const currentTerm = terms[index] || '';
    const newTerm = prompt('تعديل المصطلح الطبي:', currentTerm);
    if (newTerm !== null && newTerm.trim() !== '') {
        terms[index] = newTerm.trim();
        saveSettingsToCloudAndLocal();
        renderDictTerms();
    }
}

function addNewDictTerm(cat) {
    const input = document.getElementById('newDictTermInput');
    if (!input) return;
    const val = input.value.trim();
    let dictKey = cat;
    if (cat === 'chiefComplaint') dictKey = 'chief_complaint';
    else if (cat === 'historyPresentIllness') dictKey = 'history_present';
    else if (cat === 'reviewSystems') dictKey = 'review_systems';
    else if (cat === 'rep_title') dictKey = 'medical_report_title';
    else if (cat === 'rep_to') dictKey = 'medical_report_to';
    else if (cat === 'rep_details') dictKey = 'medical_report_details';

    if (!medicalDict[dictKey]) {
        medicalDict[dictKey] = [];
    }

    if (val && !medicalDict[dictKey].includes(val)) {
        medicalDict[dictKey].push(val);
        saveSettingsToCloudAndLocal();
        renderDictTerms();
    }
}

function removeDictTerm(category, index) {
    let dictKey = category;
    if (category === 'chiefComplaint') dictKey = 'chief_complaint';
    else if (category === 'historyPresentIllness') dictKey = 'history_present';
    else if (category === 'reviewSystems') dictKey = 'review_systems';
    else if (category === 'rep_title') dictKey = 'medical_report_title';
    else if (category === 'rep_to') dictKey = 'medical_report_to';
    else if (category === 'rep_details') dictKey = 'medical_report_details';

    if (medicalDict[dictKey]) {
        medicalDict[dictKey].splice(index, 1);
        saveSettingsToCloudAndLocal();
        renderDictTerms();
    }
}

function openBulkAddModal() {
    let modal = document.getElementById('bulkAddDictModal');
    if (!modal) {
        const modalDiv = document.createElement('div');
        modalDiv.id = 'bulkAddDictModal';
        modalDiv.style.cssText = 'display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.5); z-index:9999; justify-content:center; align-items:center;';
        modalDiv.innerHTML = `
            <div style="background:#fff; padding:20px; border-radius:12px; width:90%; max-width:500px; box-shadow:0 4px 20px rgba(0,0,0,0.2);">
                <h3 style="margin-top:0; color:#0f172a; font-size:1.1rem; margin-bottom:10px;"><i class="fa-solid fa-list-check"></i> إضافة مجموعة مصطلحات دفعة واحدة</h3>
                <p style="font-size:0.8rem; color:#64748b; margin-bottom:10px;">قم لصق القائمة هنا (كل سطر علاج أو مصطلح في سطر مستقل):</p>
                <div class="input-wrapper" style="margin-bottom:15px;">
                    <textarea id="bulkDictInput" rows="6" placeholder="علاج 1&#10;علاج 2&#10;علاج 3" style="width:100%; padding:10px; border:1px solid #cbd5e1; border-radius:8px; font-size:0.9rem; outline:none;"></textarea>
                </div>
                <div style="display:flex; justify-content:flex-end; gap:8px;">
                    <button type="button" onclick="closeBulkAddModal()" style="background:#e2e8f0; color:#334155; border:none; border-radius:8px; padding:8px 16px; font-weight:700; cursor:pointer;">إلغاء</button>
                    <button type="button" onclick="processAndSaveBulkDict()" style="background:#0d9488; color:#fff; border:none; border-radius:8px; padding:8px 16px; font-weight:700; cursor:pointer;">حفظ الكل</button>
                </div>
            </div>
        `;
        document.body.appendChild(modalDiv);
    }

    const inputEl = document.getElementById('bulkDictInput');
    if (inputEl) inputEl.value = '';
    document.getElementById('bulkAddDictModal').style.display = 'flex';
}

function closeBulkAddModal() {
    const modal = document.getElementById('bulkAddDictModal');
    if (modal) modal.style.display = 'none';
}

function processAndSaveBulkDict() {
    const textElement = document.getElementById('bulkDictInput');
    if (!textElement) {
        alert('خطأ: حقل الإدخال غير موجود.');
        return;
    }

    const text = textElement.value;
    if (!text.trim()) {
        alert('الرجاء إدخال أو لصق القائمة أولاً.');
        return;
    }

    const catSelect = document.getElementById('dictCategorySelect');
    const cat = catSelect ? catSelect.value : 'drugs';

    let dictKey = cat;
    if (cat === 'chiefComplaint') dictKey = 'chief_complaint';
    else if (cat === 'historyPresentIllness') dictKey = 'history_present';
    else if (cat === 'reviewSystems') dictKey = 'review_systems';
    else if (cat === 'rep_title') dictKey = 'medical_report_title';
    else if (cat === 'rep_to') dictKey = 'medical_report_to';
    else if (cat === 'rep_details') dictKey = 'medical_report_details';

    if (!medicalDict[dictKey]) {
        medicalDict[dictKey] = [];
    }

    let items = [];
    if (text.includes('\n')) {
        items = text.split('\n');
    } else if (text.includes(',')) {
        items = text.split(',');
    } else {
        items = [text];
    }

    let addedCount = 0;

    items.forEach(item => {
        const cleanItem = item.replace(/^\d+[\.\-\)]\s*/, '').trim();
        if (cleanItem && !medicalDict[dictKey].includes(cleanItem)) {
            medicalDict[dictKey].push(cleanItem);
            addedCount++;
        }
    });

    saveSettingsToCloudAndLocal();
    closeBulkAddModal();
    if (typeof renderDictTerms === 'function') {
        renderDictTerms();
    }
    alert(`تمت إضافة (${addedCount}) عنصر جديد إلى القاموس بنجاح!`);
}

function saveNewPatient(e) {
    e.preventDefault();
    const rawName = document.getElementById('pName').value.trim();
    const rawCity = document.getElementById('pCity') ? document.getElementById('pCity').value.trim() : '';

    const nameExists = patients.some(p => p.name.toLowerCase() === rawName.toLowerCase());
    if (nameExists) {
        alert('⚠️ تنبيه: هذا الاسم مكرر تماماً! يرجى إضافة اسم الجد الرابع داخل نفس حقل الاسم (مثال: سيف قيس قاسم محمد) لكي يقبل النظام تخزين ملف المريض بنجاح.');
        document.getElementById('pName').focus();
        return;
    }

    const newPatient = {
        id: Date.now(),
        name: rawName,
        city: rawCity,
        age: Number(document.getElementById('pAge').value),
        gender: document.getElementById('pGender').value || 'Unspecified',
        marital: document.getElementById('pMarital').value || 'Single',
        job: document.getElementById('pJob').value || 'Unspecified',
        phone: document.getElementById('pPhone').value || 'N/A',
        visits: [{ visitId: Date.now(), date: getTodayFormatted(), medHistory: {}, chiefComplaint: '', historyPresentIllness: '', reviewSystems: '', notes: '', attachments: [] }]
    };

    savePatientToCloudAndLocal(newPatient);
    openMedicalRecord(newPatient.id);
}

function renderPatientsList(list) {
    const container = document.getElementById('patientsList');
    container.innerHTML = list.length === 0
        ? '<p style="text-align:center; color:#64748b;">No matching patients found.</p>'
        : list.map(p => {
            let lastVisitDate = p.visits && p.visits.length > 0 ? p.visits[0].date : getTodayFormatted();

            return '<div class="patient-card" onclick="openMedicalRecord(' + p.id + ')" style="padding: 6px 10px !important; margin-bottom: 3px !important; min-height: 40px; display: flex; align-items: center; justify-content: space-between; background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; cursor: pointer;">' +
            '<div class="patient-info" style="display: flex; align-items: center; gap: 8px; overflow: hidden;">' +
            '<h4 style="margin: 0; font-size: 0.82rem; font-weight: 700; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 180px;">' + p.name + '</h4>' +
            '<p style="margin: 0; font-size: 0.68rem; color: #64748b; white-space: nowrap;">' + (p.city ? '(' + p.city + ') ' : '') + '<i class="fa-solid fa-phone" style="font-size:0.6rem;"></i> ' + p.phone + ' | Age: ' + p.age + '</p>' +
            '</div>' +
            '<span style="font-size: 0.7rem; padding: 2px 8px; background: #f0fdfa; color: #0f766e; border: 1px solid #ccfbf1; border-radius: 6px; white-space: nowrap; font-weight: 700;"><i class="fa-regular fa-calendar-days"></i> ' + lastVisitDate + '</span>' +
            '</div>';
        }).join('');
}

function filterPatients() {
    try {
        const searchInput = document.getElementById('searchInput');
        const query = searchInput ? searchInput.value.toLowerCase() : '';

        const genderEl = document.getElementById('filterGender');
        const ageGroupEl = document.getElementById('filterAgeGroup');
        const sortEl = document.getElementById('filterSort');

        const gender = genderEl ? genderEl.value : '';
        const ageGroup = ageGroupEl ? ageGroupEl.value : '';

        let sortOrder = sortEl ? sortEl.value : null;
        if (!sortOrder) {
            sortOrder = localStorage.getItem('clinic_archive_sort') || 'newest';
            if (sortEl) sortEl.value = sortOrder;
        } else {
            localStorage.setItem('clinic_archive_sort', sortOrder);
        }

        let filtered = patients.filter(p => {
            if (!p) return false;
            const fullNameFull = ((p.name || '') + " " + (p.city || "")).toLowerCase();
            const matchQuery = fullNameFull.includes(query) || (p.phone && String(p.phone).includes(query));
            const matchGender = !gender || p.gender === gender;
            let matchAge = true;
            const age = Number(p.age) || 0;
            if (ageGroup === 'child') matchAge = age < 18;
            else if (ageGroup === 'adult') matchAge = age >= 18 && age <= 50;
            else if (ageGroup === 'senior') matchAge = age > 50;

            return matchQuery && matchGender && matchAge;
        });

        filtered.sort((a, b) => {
            const idA = Number(a && a.id) || 0;
            const idB = Number(b && b.id) || 0;
            return sortOrder === 'oldest' ? idA - idB : idB - idA;
        });

        renderPatientsList(filtered);
    } catch (e) {
        console.error("Filter error:", e);
    }
}

function openMedicalRecord(id, saveState = true) {
    currentPatientId = id;
    navigateTo('medicalRecordScreen', 'Patient Medical Record', 'View details', saveState);
    const patient = patients.find(p => Number(p.id) === Number(id));
    if (patient) {
        document.getElementById('recPatientName').innerText = patient.name;
        document.getElementById('recPatientMeta').innerHTML = 'Age: ' + patient.age + ' | Gender: ' + (patient.gender || 'N/A') + (patient.city ? ' | المحافظة: ' + patient.city : '') + ' | Marital: ' + (patient.marital || 'N/A') + ' | Job: ' + (patient.job || 'N/A') + ' | Phone: ' + (patient.phone || 'N/A');
        renderVisits(patient.visits || [], true);
    }
}

function addNewVisit() {
    const patient = patients.find(p => Number(p.id) === Number(currentPatientId));
    if (!patient) return;
    patient.visits.unshift({ visitId: Date.now(), date: getTodayFormatted(), medHistory: {}, chiefComplaint: '', historyPresentIllness: '', reviewSystems: '', notes: '', attachments: [] });
    savePatientToCloudAndLocal(patient);
    renderVisits(patient.visits, true);
}

function renderVisits(visits, forceFullRender = true) {
    const container = document.getElementById('visitsContainer');
    container.innerHTML = visits.map((v, index) => {
        const mh = v.medHistory || {};
        let mhSummaryParts = [];

        if (mh.conditions && mh.conditions.length > 0) {
            mhSummaryParts.push('<b>الأمراض المزمنة:</b> ' + mh.conditions.join(', '));
        }
        if (mh.otherCondition) mhSummaryParts.push('<b>أخرى:</b> ' + mh.otherCondition);
        if (mh.admission) mhSummaryParts.push('<b>دخول المستشفى:</b> ' + mh.admission);
        if (mh.surgery) mhSummaryParts.push('<b>العمليات:</b> ' + mh.surgery);
        if (mh.family) mhSummaryParts.push('<b>التاريخ العائلي:</b> ' + mh.family);
        if (mh.allergy) mhSummaryParts.push('<b>حساسية الأدوية:</b> ' + mh.allergy);
        if (mh.chronicDrugs) mhSummaryParts.push('<b>أدوية مزمنة:</b> ' + mh.chronicDrugs);
        if (mh.smoking) mhSummaryParts.push('<b>التدخين:</b> ' + mh.smoking);
        if (mh.alcohol) mhSummaryParts.push('<b>الكحول:</b> ' + mh.alcohol);
        if (mh.notes) mhSummaryParts.push('<b>ملاحظات:</b> ' + mh.notes);

        const mhSummaryText = mhSummaryParts.length > 0 ? mhSummaryParts.join(' | ') : 'لم يتم تسجيل تفاصيل التاريخ المرضي بعد.';

        let bpSys = '';
        let bpDias = '';
        if (v.bp && v.bp.includes('/')) {
            const parts = v.bp.split('/');
            bpSys = parts[0] !== '___' ? parts[0] : '';
            bpDias = parts[1] ? parts[1].replace(' mmHg', '').trim() : '';
        } else if (v.bp) {
            bpSys = v.bp;
        }

        let vitalsParts = [];
        if (v.bp) vitalsParts.push('BP: ' + v.bp);
        if (v.hr) vitalsParts.push('HR: ' + v.hr + ' bpm');
        if (v.temp) vitalsParts.push('Temp: ' + v.temp + ' °C');
        if (v.bmiWeight) vitalsParts.push('Wt: ' + v.bmiWeight + ' kg');
        if (v.bmiScore) vitalsParts.push('BMI: ' + v.bmiScore);
        const vitalsSummaryStr = vitalsParts.length > 0 ? vitalsParts.join(' | ') : 'لا توجد قراءات مسجلة (اضغط للفتح)';

        const cfg = specialtyConfig;
        const repData = v.medicalReport || {};

        return '<div class="visit-card" data-visit-id="' + v.visitId + '">' +
            '<div class="visit-header">' +
            '<div style="display: flex; align-items: center; gap: 8px;">' +
            '<span>Visit Date:</span>' +
            '<input type="date" value="' + (v.date || getTodayFormatted()) + '" onchange="updateVisitDate(' + v.visitId + ', this.value)" style="background: rgba(255,255,255,0.15); color: #fff; border: 1px solid rgba(255,255,255,0.3); border-radius: 6px; padding: 2px 6px; font-size: 0.8rem; font-weight: 700; outline: none; cursor: pointer;">' +
            '</div>' +
            (visits.length > 1 ? '<button onclick="confirmDeleteVisit(' + v.visitId + ')" style="background:#fee2e2; color:#ef4444; border:none; border-radius:6px; padding:2px 8px; font-size:0.7rem; cursor:pointer;"><i class="fa-solid fa-trash"></i> Delete Visit</button>' : '') +
            '</div>' +

            (cfg.medHistory ?
            '<button type="button" class="btn-med-history" onclick="openMedHistoryModal(' + v.visitId + ')">' +
            '<span><i class="fa-solid fa-notes-medical" style="color:#0d9488;"></i> Medical History & Chronic Diseases</span>' +
            '<i class="fa-solid fa-chevron-right"></i>' +
            '</button>' +
            '<div class="medical-history-preview-card">' + mhSummaryText + '</div>' : '') +

            (cfg.chiefComplaint ?
            '<div class="field-box">' +
            '<span class="field-label">Chief Complaint (الشكوى الرئيسية)</span>' +
            '<div class="input-wrapper" style="position: relative;">' +
            '<textarea id="vChiefComplaint-' + v.visitId + '" rows="1" placeholder="Write chief complaint..." oninput="handleCleanLiveInput(this, \'chiefComplaint\', ' + v.visitId + ')" onblur="hideSuggestions(\'chiefComplaint\', ' + v.visitId + ')">' + (v.chiefComplaint || '') + '</textarea>' +
            '<div class="suggestions-box" id="suggestions-chiefComplaint-' + v.visitId + '"></div>' +
            '<div class="live-save-bar" id="save-bar-chiefComplaint-' + v.visitId + '">' +
            '<span>Save: "<strong id="line-text-chiefComplaint-' + v.visitId + '"></strong>"</span>' +
            '<button type="button" class="btn-live-save" id="btn-save-chiefComplaint-' + v.visitId + '" onmousedown="saveLineToDict(event, \'chiefComplaint\', ' + v.visitId + ')">Save</button>' +
            '</div></div></div>' : '') +

            (cfg.historyPresentIllness ?
            '<div class="field-box">' +
            '<span class="field-label">History of Present Illness - HPI (تاريخ المرض الحالي)</span>' +
            '<div class="input-wrapper" style="position: relative;">' +
            '<textarea id="vHistoryPresentIllness-' + v.visitId + '" rows="2" placeholder="Write HPI details..." oninput="handleCleanLiveInput(this, \'historyPresentIllness\', ' + v.visitId + ')" onblur="hideSuggestions(\'historyPresentIllness\', ' + v.visitId + ')">' + (v.historyPresentIllness || '') + '</textarea>' +
            '<div class="suggestions-box" id="suggestions-historyPresentIllness-' + v.visitId + '"></div>' +
            '<div class="live-save-bar" id="save-bar-historyPresentIllness-' + v.visitId + '">' +
            '<span>Save: "<strong id="line-text-historyPresentIllness-' + v.visitId + '"></strong>"</span>' +
            '<button type="button" class="btn-live-save" id="btn-save-historyPresentIllness-' + v.visitId + '" onmousedown="saveLineToDict(event, \'historyPresentIllness\', ' + v.visitId + ')">Save</button>' +
            '</div></div></div>' : '') +

            (cfg.reviewSystems ?
            '<div class="field-box">' +
            '<span class="field-label">Review of Other Systems - ROS (مراجعة الأجهزة والأنظمة)</span>' +
            '<div class="input-wrapper" style="position: relative;">' +
            '<textarea id="vReviewSystems-' + v.visitId + '" rows="2" placeholder="Write ROS details..." oninput="handleCleanLiveInput(this, \'reviewSystems\', ' + v.visitId + ')" onblur="hideSuggestions(\'reviewSystems\', ' + v.visitId + ')">' + (v.reviewSystems || '') + '</textarea>' +
            '<div class="suggestions-box" id="suggestions-reviewSystems-' + v.visitId + '"></div>' +
            '<div class="live-save-bar" id="save-bar-reviewSystems-' + v.visitId + '">' +
            '<span>Save: "<strong id="line-text-reviewSystems-' + v.visitId + '"></strong>"</span>' +
            '<button type="button" class="btn-live-save" id="btn-save-reviewSystems-' + v.visitId + '" onmousedown="saveLineToDict(event, \'reviewSystems\', ' + v.visitId + ')">Save</button>' +
            '</div></div></div>' : '') +

            (cfg.vitals ?
            '<div style="margin-bottom: 12px; border: 1px solid #cbd5e1; border-radius: 10px; background: #ffffff; overflow: hidden;">' +
            '<div onclick="toggleVitalsAccordion(' + v.visitId + ')" style="display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: #f0fdfa; cursor: pointer; border-bottom: 1px solid #e2e8f0;">' +
            '<div style="display: flex; align-items: center; gap: 8px;">' +
            '<i class="fa-solid fa-heart-pulse" style="color: #0d9488;"></i>' +
            '<span style="font-weight: 700; color: #0f766e; font-size: 0.9rem;">العلامات الحيوية (Vital Signs)</span>' +
            '<span id="vitalsSummaryText-' + v.visitId + '" style="font-size: 0.75rem; color: #64748b; font-weight: normal; margin-left: 8px;">' + vitalsSummaryStr + '</span>' +
            '</div>' +
            '<div style="display: flex; align-items: center; gap: 8px;">' +
            '<button type="button" onclick="event.stopPropagation(); openBmiCalculator(' + v.visitId + ')" style="background:#e0f2fe; color:#0369a1; border:none; border-radius:6px; padding:2px 8px; font-size:0.75rem; font-weight:700; cursor:pointer;"><i class="fa-solid fa-calculator"></i> BMI: ' + (v.bmiScore || '—') + '</button>' +
            '<i class="fa-solid fa-chevron-down" id="vitalsChevron-' + v.visitId + '" style="color: #0d9488;"></i>' +
            '</div>' +
            '</div>' +
            '<div id="vitalsContent-' + v.visitId + '" style="display: none; padding: 12px;">' +
            '<div class="vital-box" style="margin-bottom: 0;">' +
            '<div class="vital-row">' +
            '<div class="vital-item"><span class="vital-label"><i class="fa-solid fa-arrow-trend-up"></i> Systolic BP (الضغط العالي)</span>' +
            '<div class="vital-inputs"><input type="number" id="vBpSys-' + v.visitId + '" value="' + bpSys + '" placeholder="120" oninput="updateBpFields(' + v.visitId + ')"><span>mmHg</span></div></div>' +
            '<div class="vital-item"><span class="vital-label"><i class="fa-solid fa-arrow-trend-down"></i> Diastolic BP (الضغط الواطي)</span>' +
            '<div class="vital-inputs"><input type="number" id="vBpDias-' + v.visitId + '" value="' + bpDias + '" placeholder="80" oninput="updateBpFields(' + v.visitId + ')"><span>mmHg</span></div></div>' +
            '</div>' +
            '<div class="vital-row">' +
            '<div class="vital-item"><span class="vital-label"><i class="fa-solid fa-heart"></i> Heart Rate (HR)</span>' +
            '<div class="vital-inputs"><input type="number" value="' + (v.hr || '') + '" placeholder="75" oninput="updateVisitFieldData(' + v.visitId + ', \'hr\', this.value)"><span>bpm</span></div></div>' +
            '<div class="vital-item"><span class="vital-label"><i class="fa-solid fa-temperature-high"></i> Temperature</span>' +
            '<div class="vital-inputs"><input type="number" step="0.1" value="' + (v.temp || '') + '" placeholder="37.0" oninput="updateVisitFieldData(' + v.visitId + ', \'temp\', this.value)"><span>°C</span></div></div>' +
            '</div>' +
            '<div class="vital-row">' +
            '<div class="vital-item" style="grid-column: span 2;"><span class="vital-label"><i class="fa-solid fa-weight-scale"></i> Weight</span>' +
            '<div class="vital-inputs"><input type="number" value="' + (v.bmiWeight || '') + '" placeholder="70" oninput="updateVisitFieldData(' + v.visitId + ', \'bmiWeight\', this.value)"><span>kg</span></div></div>' +
            '</div></div></div></div>' : '') +

            (cfg.obsGyn ?
            '<div class="group-card" style="background:#fce7f3; border-color:#f472b6; margin-bottom:12px; padding:12px;">' +
            '<span style="font-weight:800; font-size:0.85rem; color:#be185d; display:block; margin-bottom:10px;"><i class="fa-solid fa-person-pregnant"></i> تفاصيل النسائية والتوليد (Obstetrics & Gynecology)</span>' +
            '<div style="display:flex; gap:8px; margin-bottom:8px;">' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">LMP (آخر دورة)</span><div class="input-wrapper"><input type="date" id="obsLmp-' + v.visitId + '" value="' + (v.obsLmp || '') + '" oninput="handleLmpInput(' + v.visitId + ', this.value)" style="font-size:0.85rem;"></div></div>' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">EDD (موعد الولادة)</span><div class="input-wrapper"><input type="date" id="obsEdd-' + v.visitId + '" value="' + (v.obsEdd || '') + '" oninput="updateVisitFieldData(' + v.visitId + ', \'obsEdd\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '</div><div style="display:flex; gap:8px; margin-bottom:8px;">' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">Gravidity (G)</span><div class="input-wrapper"><input type="text" value="' + (v.obsG || '') + '" placeholder="G3" oninput="updateVisitFieldData(' + v.visitId + ', \'obsG\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">Parity (P)</span><div class="input-wrapper"><input type="text" value="' + (v.obsP || '') + '" placeholder="P2" oninput="updateVisitFieldData(' + v.visitId + ', \'obsP\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">Abortions (A)</span><div class="input-wrapper"><input type="text" value="' + (v.obsA || '') + '" placeholder="A1" oninput="updateVisitFieldData(' + v.visitId + ', \'obsA\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '</div><div class="field-box" style="margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">ملاحظات السونار والفحص</span><div class="input-wrapper"><textarea rows="2" placeholder="ملاحظات..." oninput="autoResizeTextarea(this); updateVisitFieldData(' + v.visitId + ', \'obsNotes\', this.value)" style="font-size:0.85rem;">' + (v.obsNotes || '') + '</textarea></div></div></div>' : '') +

            (cfg.ortho ?
            '<div class="group-card" style="background:#fef3c7; border-color:#f59e0b; margin-bottom:12px; padding:12px;">' +
            '<span style="font-weight:800; font-size:0.85rem; color:#b45309; display:block; margin-bottom:10px;"><i class="fa-solid fa-bone"></i> العظام والمفاصل (Orthopedics)</span>' +
            '<div style="display:flex; gap:8px; margin-bottom:8px;">' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">المفصل / الإصابة</span><div class="input-wrapper"><input type="text" value="' + (v.orthoJoint || '') + '" placeholder="الركبة اليمنى" oninput="updateVisitFieldData(' + v.visitId + ', \'orthoJoint\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">درجة الخشونة</span><div class="input-wrapper"><input type="text" value="' + (v.orthoGrade || '') + '" placeholder="Grade II" oninput="updateVisitFieldData(' + v.visitId + ', \'orthoGrade\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '</div><div class="field-box" style="margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">مدى الحركة</span><div class="input-wrapper"><textarea rows="2" placeholder="ملاحظات الحركة..." oninput="autoResizeTextarea(this); updateVisitFieldData(' + v.visitId + ', \'orthoNotes\', this.value)" style="font-size:0.85rem;">' + (v.orthoNotes || '') + '</textarea></div></div></div>' : '') +

            (cfg.neuro ?
            '<div class="group-card" style="background:#f3e8ff; border-color:#c084fc; margin-bottom:12px; padding:12px;">' +
            '<span style="font-weight:800; font-size:0.85rem; color:#7e22ce; display:block; margin-bottom:10px;"><i class="fa-solid fa-brain"></i> الجملة العصبية (Neurology)</span>' +
            '<div style="display:flex; gap:8px; margin-bottom:8px;">' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">GCS</span><div class="input-wrapper"><input type="text" value="' + (v.neuroGcs || '') + '" placeholder="15/15" oninput="updateVisitFieldData(' + v.visitId + ', \'neuroGcs\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">Cranial Nerves</span><div class="input-wrapper"><input type="text" value="' + (v.neuroNerves || '') + '" placeholder="Intact" oninput="updateVisitFieldData(' + v.visitId + ', \'neuroNerves\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '</div><div class="field-box" style="margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">ملاحظات الأعصاب</span><div class="input-wrapper"><textarea rows="2" placeholder="ملاحظات..." oninput="autoResizeTextarea(this); updateVisitFieldData(' + v.visitId + ', \'neuroNotes\', this.value)" style="font-size:0.85rem;">' + (v.neuroNotes || '') + '</textarea></div></div></div>' : '') +

            (cfg.peds ?
            '<div class="group-card" style="background:#e0f2fe; border-color:#38bdf8; margin-bottom:12px; padding:12px;">' +
            '<span style="font-weight:800; font-size:0.85rem; color:#0369a1; display:block; margin-bottom:10px;"><i class="fa-solid fa-child"></i> فحص الأطفال والنمو (WHO Pediatrics)</span>' +
            '<div style="display:flex; gap:8px; margin-bottom:8px;">' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">العمر (أشهر)</span><div class="input-wrapper"><input type="number" id="pedsAgeMonths-' + v.visitId + '" value="' + (v.pedsAgeMonths || '') + '" placeholder="12" oninput="updateVisitFieldData(' + v.visitId + ', \'pedsAgeMonths\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">الوزن (كغ)</span><div class="input-wrapper"><input type="number" step="0.1" id="pedsWeight-' + v.visitId + '" value="' + (v.pedsWeight || '') + '" placeholder="9.5" oninput="updateVisitFieldData(' + v.visitId + ', \'pedsWeight\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">الطول (سم)</span><div class="input-wrapper"><input type="number" step="0.1" id="pedsHeight-' + v.visitId + '" value="' + (v.pedsHeight || '') + '" placeholder="75" oninput="updateVisitFieldData(' + v.visitId + ', \'pedsHeight\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '</div>' +
            '<button type="button" class="btn-main" onclick="calculateVisitChildGrowth(' + v.visitId + ')" style="background:#0284c7; padding:6px 12px; font-size:0.78rem; margin-top:4px; margin-bottom:8px;"><i class="fa-solid fa-calculator"></i> حساب وتقييم نمو الطفل (WHO)</button>' +
            '<div id="pedsGrowthResult-' + v.visitId + '" style="display:' + (v.pedsGrowthResult ? 'block' : 'none') + '; background:#f0fdf4; border:1px solid #86efac; border-radius:8px; padding:8px; font-size:0.78rem; color:#14532d; margin-bottom:8px;">' + (v.pedsGrowthResult || '') + '</div>' +
            '<div style="display:flex; gap:8px; margin-bottom:8px;">' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">اللقاحات</span><div class="input-wrapper"><input type="text" value="' + (v.pedsVaccine || '') + '" placeholder="مكتملة" oninput="updateVisitFieldData(' + v.visitId + ', \'pedsVaccine\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">التغذية</span><div class="input-wrapper"><input type="text" value="' + (v.pedsFeeding || '') + '" placeholder="طبيعية" oninput="updateVisitFieldData(' + v.visitId + ', \'pedsFeeding\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '</div><div class="field-box" style="margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">ملاحظات الأطفال</span><div class="input-wrapper"><textarea rows="2" placeholder="ملاحظات..." oninput="autoResizeTextarea(this); updateVisitFieldData(' + v.visitId + ', \'pedsNotes\', this.value)" style="font-size:0.85rem;">' + (v.pedsNotes || '') + '</textarea></div></div></div>' : '') +

            (cfg.derm ?
            '<div class="group-card" style="background:#ffedd5; border-color:#fb923c; margin-bottom:12px; padding:12px;">' +
            '<span style="font-weight:800; font-size:0.85rem; color:#c2410c; display:block; margin-bottom:10px;"><i class="fa-solid fa-hand-dots"></i> الجلدية والتناسلية (Dermatology)</span>' +
            '<div style="display:flex; gap:8px; margin-bottom:8px;">' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">نوع الآفة</span><div class="input-wrapper"><input type="text" value="' + (v.dermType || '') + '" placeholder="Plaque" oninput="updateVisitFieldData(' + v.visitId + ', \'dermType\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">المكان</span><div class="input-wrapper"><input type="text" value="' + (v.dermSite || '') + '" placeholder="الوجه" oninput="updateVisitFieldData(' + v.visitId + ', \'dermSite\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '</div><div class="field-box" style="margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">ملاحظات الجلدية</span><div class="input-wrapper"><textarea rows="2" placeholder="وصف الطفح..." oninput="autoResizeTextarea(this); updateVisitFieldData(' + v.visitId + ', \'dermNotes\', this.value)" style="font-size:0.85rem;">' + (v.dermNotes || '') + '</textarea></div></div></div>' : '') +

            (cfg.ent ?
            '<div class="group-card" style="background:#ecfdf5; border-color:#34d399; margin-bottom:12px; padding:12px;">' +
            '<span style="font-weight:800; font-size:0.85rem; color:#047857; display:block; margin-bottom:10px;"><i class="fa-solid fa-ear-deaf"></i> الأذن والأنف والحنجرة (ENT)</span>' +
            '<div style="display:flex; gap:8px; margin-bottom:8px;">' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">الأذن</span><div class="input-wrapper"><input type="text" value="' + (v.entEar || '') + '" placeholder="طبيعي" oninput="updateVisitFieldData(' + v.visitId + ', \'entEar\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">الحلق واللوزتين</span><div class="input-wrapper"><input type="text" value="' + (v.entThroat || '') + '" placeholder="احمرار" oninput="updateVisitFieldData(' + v.visitId + ', \'entThroat\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '</div><div class="field-box" style="margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">ملاحظات ENT</span><div class="input-wrapper"><textarea rows="2" placeholder="ملاحظات..." oninput="autoResizeTextarea(this); updateVisitFieldData(' + v.visitId + ', \'entNotes\', this.value)" style="font-size:0.85rem;">' + (v.entNotes || '') + '</textarea></div></div></div>' : '') +

            (cfg.ophthal ?
            '<div class="group-card" style="background:#e0e7ff; border-color:#818cf8; margin-bottom:12px; padding:12px;">' +
            '<span style="font-weight:800; font-size:0.85rem; color:#4338ca; display:block; margin-bottom:10px;"><i class="fa-solid fa-eye"></i> العيون (Ophthalmology)</span>' +
            '<div style="display:flex; gap:8px; margin-bottom:8px;">' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">حدة البصر (VA)</span><div class="input-wrapper"><input type="text" value="' + (v.ophthalVa || '') + '" placeholder="6/6" oninput="updateVisitFieldData(' + v.visitId + ', \'ophthalVa\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">ضغط العين (IOP)</span><div class="input-wrapper"><input type="text" value="' + (v.ophthalIop || '') + '" placeholder="15 mmHg" oninput="updateVisitFieldData(' + v.visitId + ', \'ophthalIop\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '</div><div class="field-box" style="margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">ملاحظات العيون</span><div class="input-wrapper"><textarea rows="2" placeholder="ملاحظات..." oninput="autoResizeTextarea(this); updateVisitFieldData(' + v.visitId + ', \'ophthalNotes\', this.value)" style="font-size:0.85rem;">' + (v.ophthalNotes || '') + '</textarea></div></div></div>' : '') +

            (cfg.cardio ?
            '<div class="group-card" style="background:#fee2e2; border-color:#f87171; margin-bottom:12px; padding:12px;">' +
            '<span style="font-weight:800; font-size:0.85rem; color:#b91c1c; display:block; margin-bottom:10px;"><i class="fa-solid fa-heart-pulse"></i> القلب والشرايين (Cardiology)</span>' +
            '<div style="display:flex; gap:8px; margin-bottom:8px;">' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">تخطيط القلب (ECG)</span><div class="input-wrapper"><input type="text" value="' + (v.cardioEcg || '') + '" placeholder="Normal" oninput="updateVisitFieldData(' + v.visitId + ', \'cardioEcg\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '<div class="field-box" style="flex:1; margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">أصوات القلب</span><div class="input-wrapper"><input type="text" value="' + (v.cardioSounds || '') + '" placeholder="S1 S2 normal" oninput="updateVisitFieldData(' + v.visitId + ', \'cardioSounds\', this.value)" style="font-size:0.85rem;"></div></div>' +
            '</div><div class="field-box" style="margin-bottom:0;"><span class="field-label" style="font-size:0.75rem;">ملاحظات القلب</span><div class="input-wrapper"><textarea rows="2" placeholder="ملاحظات..." oninput="autoResizeTextarea(this); updateVisitFieldData(' + v.visitId + ', \'cardioNotes\', this.value)" style="font-size:0.85rem;">' + (v.cardioNotes || '') + '</textarea></div></div></div>' : '') +

            (cfg.labs ?
            '<div class="field-box">' +
            '<span class="field-label">Lab Tests</span>' +
            '<div class="input-wrapper" style="position: relative;">' +
            '<textarea id="vLabs-' + v.visitId + '" rows="1" placeholder="Request lab tests..." oninput="handleCleanLiveInput(this, \'labs\', ' + v.visitId + ')" onblur="hideSuggestions(\'labs\', ' + v.visitId + ')">' + (v.labs || '') + '</textarea>' +
            '<div class="suggestions-box" id="suggestions-labs-' + v.visitId + '"></div>' +
            '<div class="live-save-bar" id="save-bar-labs-' + v.visitId + '">' +
            '<span>Save: "<strong id="line-text-labs-' + v.visitId + '"></strong>"</span>' +
            '<button type="button" class="btn-live-save" id="btn-save-labs-' + v.visitId + '" onmousedown="saveLineToDict(event, \'labs\', ' + v.visitId + ')">Save</button>' +
            '</div></div></div>' : '') +

            (cfg.scans ?
            '<div class="field-box">' +
            '<span class="field-label">Radiology & Scans</span>' +
            '<div class="input-wrapper" style="position: relative;">' +
            '<textarea id="vScans-' + v.visitId + '" rows="1" placeholder="Request radiology..." oninput="handleCleanLiveInput(this, \'scans\', ' + v.visitId + ')" onblur="hideSuggestions(\'scans\', ' + v.visitId + ')">' + (v.scans || '') + '</textarea>' +
            '<div class="suggestions-box" id="suggestions-scans-' + v.visitId + '"></div>' +
            '<div class="live-save-bar" id="save-bar-scans-' + v.visitId + '">' +
            '<span>Save: "<strong id="line-text-scans-' + v.visitId + '"></strong>"</span>' +
            '<button type="button" class="btn-live-save" id="btn-save-scans-' + v.visitId + '" onmousedown="saveLineToDict(event, \'scans\', ' + v.visitId + ')">Save</button>' +
            '</div></div></div>' : '') +

            (cfg.notes ?
            '<div class="field-box">' +
            '<span class="field-label">Diagnosis & Notes</span>' +
            '<div class="input-wrapper" style="position: relative;">' +
            '<textarea id="vNotes-' + v.visitId + '" rows="2" placeholder="Clinical notes & diagnosis..." oninput="handleCleanLiveInput(this, \'notes\', ' + v.visitId + ')" onblur="hideSuggestions(\'notes\', ' + v.visitId + ')">' + (v.notes || '') + '</textarea>' +
            '<div class="suggestions-box" id="suggestions-notes-' + v.visitId + '"></div>' +
            '<div class="live-save-bar" id="save-bar-notes-' + v.visitId + '">' +
            '<span>Save: "<strong id="line-text-notes-' + v.visitId + '"></strong>"</span>' +
            '<button type="button" class="btn-live-save" id="btn-save-notes-' + v.visitId + '" onmousedown="saveLineToDict(event, \'notes\', ' + v.visitId + ')">Save</button>' +
            '</div></div></div>' : '') +

            (cfg.rx ?
            '<div class="field-box">' +
            '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px; flex-wrap:wrap; gap:6px;">' +
            '<span class="field-label" style="margin-bottom:0;">Prescribed Medications (RX)</span>' +
            '<button type="button" onclick="printPrescriptionOnly(' + v.visitId + ')" style="background:#fae8ff; color:#c084fc; border:none; border-radius:8px; padding:6px 14px; font-size:0.8rem; font-weight:700; cursor:pointer; box-shadow: 0 2px 5px rgba(0,0,0,0.1);"><i class="fa-solid fa-file-prescription"></i> Print RX Prescription</button>' +
            '</div>' +
            '<div class="input-wrapper" style="position: relative;">' +
            '<textarea id="vDrugs-' + v.visitId + '" rows="3" placeholder="Write prescription drugs here..." oninput="handleDrugsInput(this, ' + v.visitId + ')" onkeydown="handleDrugsKeyDown(event, this, ' + v.visitId + ')" onblur="hideSuggestions(\'drugs\', ' + v.visitId + ')">' + (v.drugs || '') + '</textarea>' +
            '<div class="suggestions-box" id="suggestions-drugs-' + v.visitId + '"></div>' +
            '<div class="live-save-bar" id="save-bar-drugs-' + v.visitId + '">' +
            '<span>Save: "<strong id="line-text-drugs-' + v.visitId + '"></strong>"</span>' +
            '<button type="button" class="btn-live-save" id="btn-save-drugs-' + v.visitId + '" onmousedown="saveLineToDict(event, \'drugs\', ' + v.visitId + ')">Save</button>' +
            '</div></div></div>' : '') +

            (cfg.attachments ?
            '<div class="field-box">' +
            '<span class="field-label">Attachments & Medical Reports</span>' +
            '<div style="display:flex; gap:8px; margin-bottom:8px;">' +
            '<label style="flex:1; background:#f1f5f9; border:1px dashed #cbd5e1; border-radius:10px; padding:10px; text-align:center; font-size:0.8rem; font-weight:700; color:#475569; cursor:pointer;">' +
            '<i class="fa-solid fa-cloud-arrow-up"></i> رفع صور متعددة / ملف' +
            '<input type="file" accept="image/*,.pdf" multiple style="display:none;" onchange="handleFileUpload(this, ' + v.visitId + ')">' +
            '</label>' +
            '<button type="button" onclick="scanFromDesktopScanner(' + v.visitId + ')" style="flex:1; background:#f0fdfa; border:1px dashed #0d9488; border-radius:10px; padding:10px; font-size:0.8rem; font-weight:700; color:#0d9488; cursor:pointer;">' +
            '<i class="fa-solid fa-print"></i> سحب من السكانر (حاسبة)' +
            '</button>' +
            '</div>' +

            '<div style="margin-top: 10px; border: 1px solid #cbd5e1; border-radius: 10px; padding: 10px; background: #ffffff;">' +
            '<div onclick="toggleMedicalReportInputs(' + v.visitId + ')" style="display: flex; justify-content: space-between; align-items: center; cursor: pointer; font-weight: 700; color: #0d9488; font-size: 0.9rem;">' +
            '<span><i class="fa-solid fa-file-medical"></i> تقرير طبي (محفوظ تلقائياً)</span>' +
            '<i class="fa-solid fa-chevron-down" id="repChevron_' + v.visitId + '"></i>' +
            '</div>' +
            '<div id="repContainer_' + v.visitId + '" style="display: none; margin-top: 10px; border-top: 1px dashed #cbd5e1; padding-top: 10px;">' +

            '<div class="field-box" style="margin-bottom: 8px;">' +
            '<span class="field-label">عنوان التقرير</span>' +
            '<div class="input-wrapper" style="position: relative;">' +
            '<input type="text" id="rep_title_' + v.visitId + '" value="' + (repData.title || 'تقرير طبي') + '" oninput="updateReportFieldData(' + v.visitId + ', \'title\', this.value); handleCleanLiveInput(this, \'rep_title\', ' + v.visitId + ')" onblur="hideSuggestions(\'rep_title\', ' + v.visitId + ')">' +
            '<div class="suggestions-box" id="suggestions-rep_title-' + v.visitId + '"></div>' +
            '<div class="live-save-bar" id="save-bar-rep_title-' + v.visitId + '">' +
            '<span>Save: "<strong id="line-text-rep_title-' + v.visitId + '"></strong>"</span>' +
            '<button type="button" class="btn-live-save" id="btn-save-rep_title-' + v.visitId + '" onmousedown="saveLineToDict(event, \'rep_title\', ' + v.visitId + ')">Save</button>' +
            '</div></div></div>' +

            '<div class="field-box" style="margin-bottom: 8px;">' +
            '<span class="field-label">الجهة الموجه لها التقرير</span>' +
            '<div class="input-wrapper" style="position: relative;">' +
            '<input type="text" id="rep_to_' + v.visitId + '" value="' + (repData.to || '') + '" placeholder="مثال: مستشفى الحكيم التعليمي..." oninput="updateReportFieldData(' + v.visitId + ', \'to\', this.value); handleCleanLiveInput(this, \'rep_to\', ' + v.visitId + ')" onblur="hideSuggestions(\'rep_to\', ' + v.visitId + ')">' +
            '<div class="suggestions-box" id="suggestions-rep_to-' + v.visitId + '"></div>' +
            '<div class="live-save-bar" id="save-bar-rep_to-' + v.visitId + '">' +
            '<span>Save: "<strong id="line-text-rep_to-' + v.visitId + '"></strong>"</span>' +
            '<button type="button" class="btn-live-save" id="btn-save-rep_to-' + v.visitId + '" onmousedown="saveLineToDict(event, \'rep_to\', ' + v.visitId + ')">Save</button>' +
            '</div></div></div>' +

            '<div class="field-box" style="margin-bottom: 10px;">' +
            '<span class="field-label">تفاصيل التقرير والحالة السريرية</span>' +
            '<div class="input-wrapper" style="position: relative;">' +
            '<textarea id="rep_details_' + v.visitId + '" rows="3" placeholder="اكتب تفاصيل التقرير هنا..." oninput="updateReportFieldData(' + v.visitId + ', \'details\', this.value); handleCleanLiveInput(this, \'rep_details\', ' + v.visitId + ')" onblur="hideSuggestions(\'rep_details\', ' + v.visitId + ')">' + (repData.details || '') + '</textarea>' +
            '<div class="suggestions-box" id="suggestions-rep_details-' + v.visitId + '"></div>' +
            '<div class="live-save-bar" id="save-bar-rep_details-' + v.visitId + '">' +
            '<span>Save: "<strong id="line-text-rep_details-' + v.visitId + '"></strong>"</span>' +
            '<button type="button" class="btn-live-save" id="btn-save-rep_details-' + v.visitId + '" onmousedown="saveLineToDict(event, \'rep_details\', ' + v.visitId + ')">Save</button>' +
            '</div></div></div>' +

            '<button type="button" class="btn-main" onclick="openMedicalReportModal(' + v.visitId + ')" style="background: #0284c7; padding: 8px; font-size: 0.85rem;">' +
            '<i class="fa-solid fa-print"></i> معاينة وطباعة التقرير الطبي (بروية الترويسة)' +
            '</button>' +
            '</div></div>' +

            '<div style="display:flex; flex-direction:column; gap:8px; margin-top:10px;" id="attachments-container-' + v.visitId + '">' +
            (v.attachments || []).map((att, aIdx) => {
                if (!att || !att.dataUrl || att.dataUrl.length < 50) {
                    return `
                        <div style="display:flex; align-items:center; justify-content:space-between; padding:6px 10px; background:#fef2f2; border:1px solid #fca5a5; border-radius:8px; font-size:0.75rem; color:#b91c1c;">
                            <span>⚠️ صورة تالفة</span>
                            <button type="button" onclick="deleteAttachment(${v.visitId}, ${aIdx})" style="background:#fee2e2; color:#ef4444; border:none; border-radius:6px; padding:4px 10px; font-size:0.75rem; font-weight:700; cursor:pointer; display:flex; align-items:center; gap:4px;" title="حذف المرفق">
                                <i class="fa-solid fa-trash"></i> حذف
                            </button>
                        </div>
                    `;
                }
                return `
                    <div style="display:flex; align-items:center; justify-content:space-between; padding:8px 12px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; gap:10px;">
                        <div style="display:flex; align-items:center; gap:10px; overflow:hidden;">
                            <img src="${att.dataUrl}" alt="مرفق" style="width:45px; height:45px; object-fit:cover; border-radius:6px; border:1px solid #cbd5e1; cursor:pointer;" onclick="viewAttachment('${att.dataUrl}', 'image')" title="اضغط لتكبير الصورة">
                            <span style="font-size:0.8rem; color:#334155; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:180px;">
                                ${att.name || 'مرفق رقم ' + (aIdx + 1)}
                            </span>
                        </div>
                        <div style="display:flex; gap:6px; flex-shrink:0;">
                            <button type="button" onclick="viewAttachment('${att.dataUrl}', 'image')" style="background:#0284c7; color:white; border:none; border-radius:6px; padding:6px 14px; font-size:0.75rem; font-weight:700; cursor:pointer; display:flex; align-items:center; gap:4px;" title="معاينة المرفق">
                                <i class="fa-solid fa-eye"></i> معاينة
                            </button>
                            <button type="button" onclick="deleteAttachment(${v.visitId}, ${aIdx})" style="background:#fee2e2; color:#ef4444; border:none; border-radius:6px; padding:6px 12px; font-size:0.75rem; font-weight:700; cursor:pointer; display:flex; align-items:center; gap:4px;" title="حذف المرفق">
                                <i class="fa-solid fa-trash"></i> حذف
                            </button>
                        </div>
                    </div>
                `;
            }).join('') +
            '</div></div>' : '') +
            '</div>';
    }).join('');

    visits.forEach(v => {
        ['notes', 'drugs', 'labs', 'scans', 'chiefComplaint', 'historyPresentIllness', 'reviewSystems'].forEach(field => {
            const el = document.getElementById('v' + field.charAt(0).toUpperCase() + field.slice(1) + '-' + v.visitId);
            if (el) autoResizeTextarea(el);
        });
    });
}
