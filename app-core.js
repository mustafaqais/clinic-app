// ==========================================
// Clinic Master System - Part 1: Core, Auth, Subscriptions & Management (v17.96 Safe Merged + Save & Open Fix)
// ==========================================

window.targetNodeUidForNameEdit = window.targetNodeUidForNameEdit || null;
window.targetNodeUidToDelete = window.targetNodeUidToDelete || null;
window.targetNodeEmailToDelete = window.targetNodeEmailToDelete || null;
window.targetNodeUidForAvatar = window.targetNodeUidForAvatar || null;
window.targetNodeEmailForAvatar = window.targetNodeEmailForAvatar || null;
window._isCreatingNewAccount = window._isCreatingNewAccount || false;

let _doctorHeaderAvatarUnsubscribe = null;
let _accountDeletionWatcherUnsubscribe = null;
let _isForcedDeletionLogoutInProgress = false;

const FOUNDER_DELETED_NOTICE_STORAGE_KEY = 'clinic_founder_deleted_notice_msg';
const DEFAULT_FOUNDER_DELETED_MESSAGE = 'تم حذف الحساب بواسطة المؤسس';

function _getFounderEmailSafe() {
    if (typeof FOUNDER_EMAIL !== 'undefined' && FOUNDER_EMAIL) {
        return String(FOUNDER_EMAIL).trim().toLowerCase();
    }
    return 'admin@clinic.com';
}

function getActiveRxOwnerUid() {
    try {
        if (typeof sessionStorage !== 'undefined') {
            const targetUid = sessionStorage.getItem('target_doctor_uid');
            if (targetUid) return String(targetUid);
        }
    } catch (e) {}
    if (typeof currentUserId !== 'undefined' && currentUserId) {
        return String(currentUserId);
    }
    try {
        if (typeof auth !== 'undefined' && auth && auth.currentUser && auth.currentUser.uid) {
            return String(auth.currentUser.uid);
        }
    } catch (e) {}
    return 'guest';
}

function getRxDeviceSuffix() {
    const width = window.innerWidth || 1024;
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

function getSubscriberBrandStorageKey(uid = getActiveRxOwnerUid()) {
    return `clinic_custom_brand_name_${uid || 'guest'}`;
}

function isCurrentUserFounder() {
    const founderMail = _getFounderEmailSafe();
    let email = '';
    try {
        if (typeof auth !== 'undefined' && auth && auth.currentUser && auth.currentUser.email) {
            email = auth.currentUser.email;
        } else if (typeof firebase !== 'undefined' && firebase.auth && firebase.auth().currentUser && firebase.auth().currentUser.email) {
            email = firebase.auth().currentUser.email;
        }
    } catch (e) {}
    const cleanEmail = String(email || '').trim().toLowerCase();
    return cleanEmail === founderMail || cleanEmail === 'qqasim714@gmail.com' || cleanEmail === 'musqaqa009@gmail.com';
}

function isFounderAccountRecord(accountData = {}, uid = '') {
    const founderMail = _getFounderEmailSafe();
    const knownFounderEmails = [founderMail, 'qqasim714@gmail.com', 'musqaqa009@gmail.com'];
    const emailVal = String(accountData.email || accountData.userEmail || '').trim().toLowerCase();
    const roleVal = String(accountData.role || '').trim().toLowerCase();

    if (roleVal === 'founder') return true;
    if (emailVal && knownFounderEmails.includes(emailVal)) return true;
    if (uid && typeof currentUserId !== 'undefined' && currentUserId && String(uid) === String(currentUserId) && isCurrentUserFounder()) {
        return true;
    }
    return false;
}

async function resolveSubscriberHierarchyDocRef(targetUid, targetEmail = '') {
    if (typeof db === 'undefined' || !db || !targetUid) return null;

    const cleanUid = String(targetUid).trim();
    const directRef = db.collection('network_hierarchy').doc(cleanUid);
    const directSnap = await directRef.get().catch(() => null);
    if (directSnap && directSnap.exists) {
        return directRef;
    }

    const byUidSnap = await db.collection('network_hierarchy').where('uid', '==', cleanUid).limit(1).get().catch(() => null);
    if (byUidSnap && !byUidSnap.empty) {
        return byUidSnap.docs[0].ref;
    }

    if (targetEmail) {
        const cleanEmail = String(targetEmail).trim().toLowerCase();
        const byEmailSnap = await db.collection('network_hierarchy').where('email', '==', cleanEmail).limit(1).get().catch(() => null);
        if (byEmailSnap && !byEmailSnap.empty) {
            return byEmailSnap.docs[0].ref;
        }
    }

    return directRef;
}

function resetAllStateForBrandNewAccount(newUid = '') {
    try {
        const keysToRemove = [
            'clinic_dict',
            'clinic_sec_account',
            'clinic_specialty_config',
            'clinic_custom_brand_name',
            'doctor_rx_template',
            'clinic_rx_image',
            'doctor_rx_layout',
            'doctor_rx_layout_mobile',
            'doctor_rx_layout_tablet',
            'doctor_rx_layout_desktop',
            'clinic_rx_paper_size',
            'clinic_doctor_avatar',
            'clinic_doctor_avatar_default',
            'clinic_doctor_avatar_guest'
        ];
        keysToRemove.forEach(k => localStorage.removeItem(k));

        if (newUid) {
            localStorage.removeItem('clinic_dict_' + newUid);
            localStorage.removeItem('clinic_trash_' + newUid);
            localStorage.removeItem('clinic_doctor_avatar_' + newUid);
            localStorage.removeItem(getRxImageStorageKey(newUid));
            localStorage.removeItem(getRxPaperSizeStorageKey(newUid));
            localStorage.removeItem(getRxLayoutStorageKey(newUid, true));
            localStorage.removeItem(getRxLayoutStorageKey(newUid, false));
            localStorage.removeItem(getSubscriberBrandStorageKey(newUid));
            localStorage.setItem('clinic_dict_initialized_' + newUid, 'true');
        }

        sessionStorage.removeItem('current_screen');
        sessionStorage.removeItem('header_title');
        sessionStorage.removeItem('header_sub');
        sessionStorage.removeItem('current_patient_id');
    } catch (e) {}

    if (typeof patients !== 'undefined') patients = [];
    if (typeof trashBin !== 'undefined') trashBin = [];
    if (typeof currentPatientId !== 'undefined') currentPatientId = null;
    if (typeof currentDoctorRxImage !== 'undefined') currentDoctorRxImage = '';
    if (typeof medicalDict !== 'undefined') medicalDict = {};
    if (typeof secretaryAccount !== 'undefined') secretaryAccount = { email: '', password: '' };

    if (typeof renderDoctorHeaderAvatarImage === 'function') {
        renderDoctorHeaderAvatarImage('');
    }
}

function ensureEmptyDictionaryForNewAccount(uid = getActiveRxOwnerUid()) {
    if (!uid || uid === 'guest') return;
    const initializedKey = 'clinic_dict_initialized_' + uid;
    const isInitialized = localStorage.getItem(initializedKey) === 'true';

    if (!isInitialized) {
        if (typeof medicalDict !== 'undefined') {
            medicalDict = {};
        }
        try {
            localStorage.setItem('clinic_dict', JSON.stringify({}));
            localStorage.setItem('clinic_dict_' + uid, JSON.stringify({}));
            localStorage.setItem(initializedKey, 'true');
        } catch (e) {}

        if (navigator.onLine && typeof db !== 'undefined' && db && !isCurrentUserFounder()) {
            db.collection('users_data').doc(String(uid)).set({
                dictionary: {}
            }, { merge: true }).catch(() => {});
        }
    }
}

function forceOpenAppContainerImmediately(mode = 'viewer') {
    const authScreen = document.getElementById('authScreen');
    const activScreen = document.getElementById('activationScreen');
    const appCont = document.getElementById('appContainer');

    if (authScreen) {
        authScreen.style.setProperty('display', 'none', 'important');
        authScreen.classList.remove('active', 'show', 'open');
    }
    if (activScreen) {
        activScreen.style.setProperty('display', 'none', 'important');
    }
    if (appCont) {
        appCont.style.setProperty('display', 'flex', 'important');
        appCont.style.setProperty('visibility', 'visible', 'important');
        appCont.style.setProperty('opacity', '1', 'important');
    }

    const submitBtns = document.querySelectorAll('#authScreen button, .auth-submit-btn, #authSubmitBtn');
    submitBtns.forEach(btn => {
        btn.disabled = false;
    });

    if (mode === 'viewer' && typeof setupViewerModePendingActivation === 'function') {
        setupViewerModePendingActivation();
    }
}

async function invokeCloudDeleteAuthUser(uid, email = '') {
    if (!uid) return { skipped: true };
    try {
        if (typeof firebase !== 'undefined' && typeof firebase.functions === 'function') {
            const callable = firebase.functions().httpsCallable('deleteAuthUser');
            const res = await callable({ uid: String(uid), email: String(email || '') });
            return res && res.data ? res.data : { success: true };
        }
    } catch (fnErr) {}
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

function applySubscriberHeaderBrand(brandName, uid = getActiveRxOwnerUid()) {
    const cleanName = String(brandName || '').trim();
    if (!cleanName) return;

    try {
        if (uid && uid !== 'guest') {
            localStorage.setItem(getSubscriberBrandStorageKey(uid), cleanName);
        }
        if (!isCurrentUserFounder()) {
            localStorage.setItem('clinic_custom_brand_name', cleanName);
        }
    } catch (e) {}

    const titleEl = document.getElementById('headerTitle');
    if (titleEl) {
        titleEl.innerText = cleanName;
    }

    const mainScreen = document.getElementById('mainScreen');
    if (mainScreen) {
        const candidates = mainScreen.querySelectorAll('h1, h2, .brand-title, .doctor-name, .header-title');
        candidates.forEach(el => {
            const txt = (el.textContent || '').trim();
            if (txt === 'Dr. Mustafa Qais' || txt === 'نظام عيادة ماستر') {
                el.textContent = cleanName;
            }
        });
    }
}

// ==========================================
// One-Time Founder Activation Codes (14d / 7d / 1y)
// ==========================================
function _generateRandomCodeSegment(length = 4) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < length; i++) {
        out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
}

function _displayGeneratedCodeInUI(code, label, days) {
    const textSelectors = [
        '#generatedCodeDisplay',
        '#founderGeneratedCode',
        '#codeGeneratorOutput',
        '#generatedCodeText',
        '#codeOutputBox',
        '.generated-code-box',
        '.generated-code-text'
    ];
    let updatedAny = false;

    for (const sel of textSelectors) {
        const el = document.querySelector(sel);
        if (el) {
            if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
                el.value = code;
            } else {
                el.textContent = code;
            }
            updatedAny = true;
        }
    }

    const panel = document.getElementById('founderControlPanel');
    if (panel) {
        const candidates = panel.querySelectorAll('div, p, span, code, pre');
        for (const node of candidates) {
            if (node.children.length === 0) {
                const txt = (node.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
                if (txt.includes('click buttons above to generate key') || txt.startsWith('cm-')) {
                    node.textContent = code;
                    node.style.fontWeight = '800';
                    node.style.letterSpacing = '1px';
                    node.style.color = '#0f766e';
                    updatedAny = true;
                } else if (txt.includes('select type to create valid code')) {
                    node.textContent = `كود لمرة واحدة (${label} - ${days} يوم) — يُحرق فور أول تفعيل`;
                    node.style.color = '#0f766e';
                    node.style.fontWeight = '700';
                }
            }
        }
    }

    return updatedAny;
}

window.generateFounderActivationCode = async function (planTypeOrDays) {
    if (!isCurrentUserFounder()) {
        alert('⚠️ هذه الخاصية متاحة للمؤسس فقط.');
        return null;
    }
    if (!navigator.onLine || typeof db === 'undefined' || !db) {
        alert('⚠️ الاتصال بالإنترنت مطلوب لتوليد وحفظ كود التفعيل.');
        return null;
    }

    let days = 14;
    let prefix = '14D';
    let label = '14d Trial';

    if (planTypeOrDays === 7 || planTypeOrDays === '7d' || planTypeOrDays === 'extension' || planTypeOrDays === 'weekly') {
        days = 7;
        prefix = '7D';
        label = '7d Extension';
    } else if (planTypeOrDays === 365 || planTypeOrDays === '1y' || planTypeOrDays === 'annual' || planTypeOrDays === 'yearly') {
        days = 365;
        prefix = '1Y';
        label = '1y Annual';
    }

    const code = `CM-${prefix}-${_generateRandomCodeSegment(4)}-${_generateRandomCodeSegment(4)}`;

    try {
        await db.collection('activation_codes').doc(code).set({
            code: code,
            days: days,
            planLabel: label,
            used: false,
            oneTimeOnly: true,
            usedByUid: null,
            usedByEmail: null,
            usedAt: null,
            createdBy: (typeof currentUserId !== 'undefined' && currentUserId) || 'founder',
            createdAt: new Date().toISOString()
        });

        _displayGeneratedCodeInUI(code, label, days);

        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(code);
            }
        } catch (e) {}

        alert(`✅ تم توليد كود لمرة واحدة (${label} / ${days} يوم) وحفظه:\n${code}`);
        return code;
    } catch (err) {
        alert('❌ تعذر حفظ الكود في قاعدة البيانات: ' + err.message);
        return null;
    }
};

window.redeemOneTimeActivationCode = async function (rawCodeInput) {
    const codeInputEl = document.getElementById('activationInput');
    const code = String(rawCodeInput || (codeInputEl ? codeInputEl.value : '') || '')
        .trim()
        .toUpperCase();

    if (!code) {
        alert('يرجى إدخال كود التفعيل أولاً.');
        return false;
    }

    const uid = (typeof auth !== 'undefined' && auth && auth.currentUser && auth.currentUser.uid) || (typeof currentUserId !== 'undefined' ? currentUserId : '');
    const email = (typeof auth !== 'undefined' && auth && auth.currentUser && auth.currentUser.email) || '';

    if (!uid) {
        alert('يرجى تسجيل الدخول أولاً لتفعيل الحساب.');
        return false;
    }
    if (!navigator.onLine || typeof db === 'undefined' || !db) {
        alert('الاتصال بالإنترنت مطلوب للتحقق من الكود.');
        return false;
    }

    const codeRef = db.collection('activation_codes').doc(code);

    try {
        let grantedDays = 0;
        let newExpiryIso = '';

        await db.runTransaction(async (tx) => {
            const codeSnap = await tx.get(codeRef);
            if (!codeSnap.exists) {
                throw new Error('كود التفعيل غير صحيح أو غير موجود.');
            }

            const codeData = codeSnap.data() || {};
            if (codeData.used === true) {
                throw new Error('هذا الكود تم استخدامه مسبقاً ولا يعمل في حساب آخر.');
            }

            grantedDays = Number(codeData.days) || 0;
            if (grantedDays <= 0) {
                throw new Error('مدة هذا الكود غير صالحة.');
            }

            const userRef = await resolveSubscriberHierarchyDocRef(uid, email);
            const userSnap = userRef ? await tx.get(userRef) : null;
            const userData = userSnap && userSnap.exists ? (userSnap.data() || {}) : {};
            const targetUserRef = userRef || db.collection('network_hierarchy').doc(String(uid));

            let baseDate = new Date();
            if (userData.expiryDate) {
                const existingTime = new Date(userData.expiryDate).getTime();
                if (!Number.isNaN(existingTime) && existingTime > Date.now()) {
                    baseDate = new Date(userData.expiryDate);
                }
            }
            baseDate.setDate(baseDate.getDate() + grantedDays);
            newExpiryIso = baseDate.toISOString();

            tx.update(codeRef, {
                used: true,
                usedByUid: String(uid),
                usedByEmail: String(email).toLowerCase(),
                usedAt: new Date().toISOString()
            });

            tx.set(targetUserRef, {
                uid: String(uid),
                email: String(email).toLowerCase(),
                isActivated: true,
                isSubscriptionExpired: false,
                expiryDate: newExpiryIso,
                lastActivatedCode: code,
                activatedAt: new Date().toISOString()
            }, { merge: true });
        });

        localStorage.setItem('sub_activated_' + uid, 'true');
        localStorage.setItem('sub_expiry_' + uid, newExpiryIso);

        alert(`✅ تم تفعيل الحساب بنجاح وإضافة (${grantedDays} يوم)، وتم حرق الكود لكي لا يُستخدم مرة أخرى.`);
        if (typeof setupClientInterfaceAfterAuth === 'function') {
            setupClientInterfaceAfterAuth(newExpiryIso, false);
        }
        return true;
    } catch (err) {
        alert('❌ ' + (err && err.message ? err.message : 'تعذر تفعيل الكود.'));
        return false;
    }
};

window.verifyActivationCode = async function (rawCodeInput) {
    return await window.redeemOneTimeActivationCode(rawCodeInput);
};

function _bindFounderCodeGeneratorButtons() {
    const panel = document.getElementById('founderControlPanel');
    if (!panel) return;

    const buttons = panel.querySelectorAll('button');
    buttons.forEach(btn => {
        if (btn.dataset.codeGenBound === 'true') return;
        const txt = (btn.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();

        if (txt.includes('14d') || txt.includes('trial') || txt.includes('أسبوعين') || txt.includes('14')) {
            btn.dataset.codeGenBound = 'true';
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                window.generateFounderActivationCode(14);
            });
        } else if (txt.includes('7d') || txt.includes('extension') || txt.includes('أسبوع') || txt.includes('7')) {
            btn.dataset.codeGenBound = 'true';
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                window.generateFounderActivationCode(7);
            });
        } else if (txt.includes('1y') || txt.includes('annual') || txt.includes('سنوي') || txt.includes('365')) {
            btn.dataset.codeGenBound = 'true';
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                window.generateFounderActivationCode(365);
            });
        }
    });
}

// ==========================================
// Viewer Mode (Unactivated New Accounts until Activated)
// ==========================================
function setupViewerModePendingActivation(messageText = 'أنت الآن في وضع المشاهدة — الحساب بانتظار التفعيل من قاعدة بيانات المشتركين أو عبر كود تفعيل لمرة واحدة.') {
    if (typeof isSubscriptionExpired !== 'undefined') isSubscriptionExpired = true;
    if (typeof isUserSecretary !== 'undefined') isUserSecretary = false;

    const authScreen = document.getElementById('authScreen');
    const activScreen = document.getElementById('activationScreen');
    const appCont = document.getElementById('appContainer');
    const founderPanel = document.getElementById('founderControlPanel');
    const networkCard = document.getElementById('networkMenuCard');
    const cardPerms = document.getElementById('cardPermissions');

    if (authScreen) {
        authScreen.style.setProperty('display', 'none', 'important');
        authScreen.classList.remove('active', 'show', 'open');
    }
    if (activScreen) {
        activScreen.style.setProperty('display', 'none', 'important');
    }
    if (appCont) {
        appCont.style.setProperty('display', 'flex', 'important');
        appCont.style.setProperty('visibility', 'visible', 'important');
        appCont.style.setProperty('opacity', '1', 'important');
    }
    if (founderPanel) founderPanel.style.display = 'none';
    if (networkCard) networkCard.style.display = 'none';
    if (cardPerms) cardPerms.style.display = 'none';

    const submitBtns = document.querySelectorAll('#authScreen button, #authSubmitBtn, .auth-submit-btn');
    submitBtns.forEach(btn => {
        btn.disabled = false;
    });

    if (typeof showAllCardsForDoctor === 'function') {
        showAllCardsForDoctor();
    }

    const cardNewPat = document.getElementById('cardNewPatient');
    if (cardNewPat) {
        cardNewPat.classList.add('disabled-card');
        cardNewPat.onclick = function (e) {
            if (e) e.preventDefault();
            alert('⚠️ التطبيق حالياً في وضع المشاهدة ولا يسمح بإدخال ملف مريض. يرجى تفعيل الحساب من قاعدة بيانات المشتركين أو بكود تفعيل لمرة واحدة.');
            if (typeof openSupportModal === 'function') openSupportModal();
        };
    }

    const banner = document.getElementById('subStatusBanner');
    const titleEl = document.getElementById('subBannerTitle');
    const textEl = document.getElementById('subBannerText');
    if (banner) {
        banner.style.display = 'flex';
        banner.className = 'sub-status-banner expired';
    }
    if (titleEl) {
        titleEl.innerHTML = '<i class="fa-solid fa-eye"></i> وضع المشاهدة - بانتظار التفعيل';
    }
    if (textEl) {
        textEl.innerText = messageText;
    }

    if (typeof navigateTo === 'function') {
        navigateTo('mainScreen', 'حساب طبيب', 'Cloud Secure Dashboard', false);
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
    if (typeof patientsListenerUnsubscribe !== 'undefined' && typeof patientsListenerUnsubscribe === 'function') {
        try { patientsListenerUnsubscribe(); } catch (e) {}
        patientsListenerUnsubscribe = null;
    }
    if (typeof _doctorHeaderAvatarUnsubscribe === 'function') {
        try { _doctorHeaderAvatarUnsubscribe(); } catch (e) {}
        _doctorHeaderAvatarUnsubscribe = null;
    }

    clearSharedRxCacheOnAccountSwitch();

    const cleanupAndShowAuth = () => {
        if (typeof currentUserId !== 'undefined') currentUserId = null;
        if (typeof isUserSecretary !== 'undefined') isUserSecretary = false;
        if (typeof isSubscriptionExpired !== 'undefined') isSubscriptionExpired = false;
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
        if (appCont) appCont.style.setProperty('display', 'none', 'important');
        if (activScreen) activScreen.style.setProperty('display', 'none', 'important');
        if (authScreen) authScreen.style.setProperty('display', 'flex', 'important');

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

function clearSharedRxCacheOnAccountSwitch(keepUid = '') {
    try {
        localStorage.removeItem('doctor_rx_template');
        localStorage.removeItem('clinic_rx_image');
        localStorage.removeItem('doctor_rx_layout');
        localStorage.removeItem('doctor_rx_layout_mobile');
        localStorage.removeItem('doctor_rx_layout_tablet');
        localStorage.removeItem('doctor_rx_layout_desktop');
        localStorage.removeItem('clinic_rx_paper_size');

        localStorage.removeItem('clinic_doctor_avatar');
        localStorage.removeItem('clinic_doctor_avatar_default');
        localStorage.removeItem('clinic_doctor_avatar_guest');
        localStorage.removeItem('clinic_custom_brand_name');

        if (keepUid) {
            for (let i = localStorage.length - 1; i >= 0; i--) {
                const k = localStorage.key(i);
                if (k && k.startsWith('clinic_doctor_avatar_') && k !== 'clinic_doctor_avatar_' + keepUid) {
                    localStorage.removeItem(k);
                }
            }
        }
    } catch (e) {}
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
        #medHistoryModal { padding: 10px !important; overflow-y: auto !important; }
        #medHistoryModal > div, #medHistoryModal .modal-content, #medHistoryModal .modal-box {
            width: 96% !important; max-width: 980px !important; max-height: 92vh !important;
            overflow-y: auto !important; padding: 14px 18px !important; border-radius: 14px !important; box-sizing: border-box !important;
        }
    `;
}

// ==========================================
// Doctor Header Avatar Sync & Founder Upload (Persistent Across Login/Logout)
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

function compressAvatarForSubscriber(file, maxSize = 200, quality = 0.72) {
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
    if (!ownerUid || ownerUid === 'guest') {
        renderDoctorHeaderAvatarImage('');
        return;
    }

    const cleanUid = String(ownerUid).trim();
    const cacheKey = 'clinic_doctor_avatar_' + cleanUid;
    let resolvedAvatar = localStorage.getItem(cacheKey) || '';
    if (resolvedAvatar) {
        renderDoctorHeaderAvatarImage(resolvedAvatar);
    }

    if (typeof _doctorHeaderAvatarUnsubscribe === 'function') {
        _doctorHeaderAvatarUnsubscribe();
        _doctorHeaderAvatarUnsubscribe = null;
    }

    if (typeof db === 'undefined' || !db) return;

    let gotHierarchy = false;
    let gotUsersData = false;
    let hierarchyAvatar = '';
    let usersDataAvatar = '';

    const syncResolvedAvatar = () => {
        const candidate = hierarchyAvatar || usersDataAvatar || '';
        if (candidate) {
            resolvedAvatar = candidate;
            try { localStorage.setItem(cacheKey, candidate); } catch (e) {}
            renderDoctorHeaderAvatarImage(candidate);
        } else if (gotHierarchy && gotUsersData) {
            resolvedAvatar = '';
            try { localStorage.removeItem(cacheKey); } catch (e) {}
            renderDoctorHeaderAvatarImage('');
        }
    };

    try {
        const unsubHierarchy = db.collection('network_hierarchy').doc(cleanUid).onSnapshot((snap) => {
            gotHierarchy = true;
            if (snap.exists) {
                const d = snap.data() || {};
                hierarchyAvatar = d.doctorAvatarBase64 || d.avatarUrl || '';
            }
            syncResolvedAvatar();
        }, () => {
            gotHierarchy = true;
            syncResolvedAvatar();
        });

        const unsubUsersData = db.collection('users_data').doc(cleanUid).onSnapshot((snap) => {
            gotUsersData = true;
            if (snap.exists) {
                const d = snap.data() || {};
                usersDataAvatar = d.doctorAvatarBase64 || d.avatarUrl || '';
            }
            syncResolvedAvatar();
        }, () => {
            gotUsersData = true;
            syncResolvedAvatar();
        });

        _doctorHeaderAvatarUnsubscribe = () => {
            try { unsubHierarchy(); } catch (e) {}
            try { unsubUsersData(); } catch (e) {}
        };
    } catch (err) {}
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
    const targetEmail = window.targetNodeEmailForAvatar || '';
    const fileInput = document.getElementById('founderAvatarFileInput');
    const file = fileInput && fileInput.files ? fileInput.files[0] : null;
    const statusEl = document.getElementById('founderAvatarModalStatus');
    const confirmBtn = document.getElementById('founderConfirmAvatarBtn');

    if (!file) {
        alert('⚠️ يرجى اختيار صورة أولاً.');
        return;
    }
    if (!navigator.onLine || typeof db === 'undefined' || !db) {
        alert('⚠️ الاتصال بالإنترنت مطلوب لحفظ الصورة في حساب الدكتور.');
        return;
    }

    try {
        if (confirmBtn) confirmBtn.disabled = true;
        if (statusEl) statusEl.innerHTML = '⏳ جاري ضغط الصورة ورفعها إلى حساب الدكتور...';

        const compressedBase64 = await compressAvatarForSubscriber(file, 200, 0.72);
        let resolvedUid = String(targetUid || '').trim();
        const docRef = resolvedUid
            ? await resolveSubscriberHierarchyDocRef(resolvedUid, targetEmail)
            : (targetEmail ? await resolveSubscriberHierarchyDocRef(targetEmail, targetEmail) : null);

        if (docRef && docRef.id) {
            resolvedUid = docRef.id;
        }

        if (!resolvedUid && targetEmail) {
            const q = await db.collection('network_hierarchy').where('email', '==', String(targetEmail).trim().toLowerCase()).limit(1).get().catch(() => null);
            if (q && !q.empty) {
                resolvedUid = q.docs[0].id;
            }
        }

        if (!resolvedUid) {
            throw new Error('لم يتم العثور على معرف حساب الدكتور.');
        }

        const payload = {
            uid: resolvedUid,
            doctorAvatarBase64: compressedBase64,
            avatarUrl: compressedBase64,
            avatarUpdatedAt: new Date().toISOString()
        };

        if (docRef) {
            await docRef.set(payload, { merge: true });
        }
        await db.collection('network_hierarchy').doc(resolvedUid).set(payload, { merge: true });
        await db.collection('users_data').doc(resolvedUid).set(payload, { merge: true });

        try {
            localStorage.setItem('clinic_doctor_avatar_' + resolvedUid, compressedBase64);
        } catch (e) {}

        const activeOwnerUid = sessionStorage.getItem('target_doctor_uid') || (typeof currentUserId !== 'undefined' ? currentUserId : '');
        if (activeOwnerUid && String(activeOwnerUid) === String(resolvedUid)) {
            renderDoctorHeaderAvatarImage(compressedBase64);
        }

        if (statusEl) {
            statusEl.innerHTML = '✅ تم حفظ الصورة في حساب الدكتور وستبقى محفوظة حتى بعد تسجيل الخروج!';
        }

        setTimeout(() => {
            closeFounderUploadAvatarModal();
            openNetworkHierarchy();
        }, 450);
    } catch (err) {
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
    if (typeof currentUserId === 'undefined' || !currentUserId || !navigator.onLine) return;
    if (typeof isSubscriptionExpired !== 'undefined' && isSubscriptionExpired) return;
    const ownerUid = getActiveRxOwnerUid();
    if (!ownerUid || ownerUid === 'guest') return;

    if (typeof patients !== 'undefined' && Array.isArray(patients)) {
        patients.forEach(patient => {
            db.collection('users_data').doc(ownerUid).collection('patients').doc(String(patient.id)).set(patient).catch(() => {});
        });
    }

    const accountRxImage = localStorage.getItem(getRxImageStorageKey(ownerUid)) || '';
    const accountRxLayout = getRxLayoutForOwner(ownerUid);
    const accountPaperSize = localStorage.getItem(getRxPaperSizeStorageKey(ownerUid)) || 'a4';
    const accountAvatar = localStorage.getItem('clinic_doctor_avatar_' + ownerUid) || '';

    const syncPayload = {
        rxImage: accountRxImage,
        rxLayout: accountRxLayout,
        rxPaperSize: accountPaperSize,
        dictionary: typeof medicalDict !== 'undefined' ? medicalDict : {},
        trashBin: typeof trashBin !== 'undefined' ? trashBin : [],
        secretaryAccount: typeof secretaryAccount !== 'undefined' ? secretaryAccount : { email: '', password: '' },
        specialtyConfig: typeof specialtyConfig !== 'undefined' ? specialtyConfig : {},
        updatedAt: new Date().toISOString()
    };
    if (accountAvatar) {
        syncPayload.doctorAvatarBase64 = accountAvatar;
        syncPayload.avatarUrl = accountAvatar;
    }

    db.collection('users_data').doc(ownerUid).set(syncPayload, { merge: true }).catch(() => {});
}

let screenHistory = ['mainScreen'];

function navigateTo(screenId, title = null, sub = 'Cloud Secure Dashboard', saveState = true) {
    if (typeof isSubscriptionExpired !== 'undefined' && !isSubscriptionExpired) {
        autoSaveMedicalRecord();
    }
    if (screenId === 'dictScreen') {
        ensureEmptyDictionaryForNewAccount(getActiveRxOwnerUid());
    }
    hideAllScreensInner();

    const target = document.getElementById(screenId);
    if (target) target.style.display = 'block';

    if (screenId === 'addPatientScreen') {
        const fieldsToReset = ['pName', 'pAge', 'pGender', 'pCity', 'pMarital', 'pJob', 'pPhone'];
        fieldsToReset.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                if (el.tagName === 'SELECT') el.selectedIndex = 0;
                else el.value = '';
            }
        });
    }

    const ownerUid = getActiveRxOwnerUid();
    const savedOwnerBrand = (ownerUid && ownerUid !== 'guest') ? localStorage.getItem(getSubscriberBrandStorageKey(ownerUid)) : '';
    const customBrandName = savedOwnerBrand || (!isCurrentUserFounder() ? localStorage.getItem('clinic_custom_brand_name') : '') || "نظام عيادة ماستر";
    const headerTitleText = (screenId === 'mainScreen') ? customBrandName : (title || customBrandName);

    const headerTitleEl = document.getElementById('headerTitle');
    const headerSubEl = document.getElementById('headerSub');
    if (headerTitleEl) headerTitleEl.innerText = headerTitleText;
    if (headerSubEl) headerSubEl.innerText = sub;

    const cachedAvatar = (ownerUid && ownerUid !== 'guest')
        ? (localStorage.getItem('clinic_doctor_avatar_' + ownerUid) || '')
        : '';
    if (cachedAvatar) {
        renderDoctorHeaderAvatarImage(cachedAvatar);
    }

    if (saveState) {
        sessionStorage.setItem('current_screen', screenId);
        sessionStorage.setItem('header_title', headerTitleText);
        sessionStorage.setItem('header_sub', sub);
        if (screenId !== 'medicalRecordScreen') {
            sessionStorage.removeItem('current_patient_id');
            if (typeof currentPatientId !== 'undefined') currentPatientId = null;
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
        if (isCurrentUserFounder()) {
            _bindFounderCodeGeneratorButtons();
        }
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
    if (typeof isSubscriptionExpired !== 'undefined' && !isSubscriptionExpired) {
        autoSaveMedicalRecord();
    }
    if (screenHistory.length > 1) {
        screenHistory.pop();
        const prevScreen = screenHistory[screenHistory.length - 1];

        hideAllScreensInner();
        const prevEl = document.getElementById(prevScreen);
        if (prevEl) prevEl.style.display = 'block';
        sessionStorage.setItem('current_screen', prevScreen);

        const ownerUid = getActiveRxOwnerUid();
        const savedOwnerBrand = (ownerUid && ownerUid !== 'guest') ? localStorage.getItem(getSubscriberBrandStorageKey(ownerUid)) : '';
        const customBrandName = savedOwnerBrand || (!isCurrentUserFounder() ? localStorage.getItem('clinic_custom_brand_name') : '') || "نظام عيادة ماستر";
        const topNavButtons = document.getElementById('topNavButtons');
        const backBtn = document.getElementById('backBtn');
        const mainMenuBtn = document.getElementById('mainMenuBtn');

        if (prevScreen === 'mainScreen') {
            if (topNavButtons) topNavButtons.style.display = 'none';
            if (backBtn) backBtn.style.display = 'none';
            if (mainMenuBtn) mainMenuBtn.style.display = 'none';

            const tEl = document.getElementById('headerTitle');
            const sEl = document.getElementById('headerSub');
            const subTxt = (typeof translations !== 'undefined' && typeof currentLang !== 'undefined' && translations[currentLang]) ? translations[currentLang].headerSub : 'Cloud Secure Dashboard';
            if (tEl) tEl.innerText = customBrandName;
            if (sEl) sEl.innerText = subTxt;
            sessionStorage.setItem('header_title', customBrandName);
            sessionStorage.setItem('header_sub', subTxt);
            sessionStorage.removeItem('current_patient_id');
            if (typeof currentPatientId !== 'undefined') currentPatientId = null;
            if (isCurrentUserFounder()) {
                _bindFounderCodeGeneratorButtons();
            }
        } else {
            if (topNavButtons) topNavButtons.style.display = 'flex';
            if (backBtn) backBtn.style.display = 'flex';
            if (mainMenuBtn) mainMenuBtn.style.display = 'flex';
        }
    } else {
        showMainMenu();
    }
}

window.addEventListener('popstate', function () {
    if (screenHistory.length > 1) {
        goBackScreen();
    } else {
        history.pushState(null, '', window.location.href);
    }
});

history.pushState(null, '', window.location.href);

function hideAllScreensInner() {
    const ids = [
        'mainScreen', 'addPatientScreen', 'rxTemplateScreen', 'specialtiesDashboardScreen',
        'archiveScreen', 'trashScreen', 'medicalRecordScreen', 'dictScreen',
        'networkScreen', 'analyticsScreen', 'settingsScreen', 'backupScreen', 'permissionsScreen'
    ];
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
}

function applyLanguage() {
    if (typeof currentLang !== 'undefined') {
        localStorage.setItem('clinic_lang', currentLang);
    }
}

function applyDarkModeState() {
    if (typeof isDarkMode !== 'undefined' && isDarkMode) {
        document.body.classList.add('dark-mode');
    } else {
        document.body.classList.remove('dark-mode');
    }
}

function toggleLanguage() {
    if (typeof currentLang !== 'undefined') {
        currentLang = currentLang === 'ar' ? 'en' : 'ar';
        applyLanguage();
    }
    location.reload();
}

function toggleDarkMode() {
    if (typeof isDarkMode !== 'undefined') {
        isDarkMode = !isDarkMode;
        localStorage.setItem('clinic_dark_mode', isDarkMode);
        applyDarkModeState();
    }
}

window.addEventListener("DOMContentLoaded", () => {
    try {
        const pDateEl = document.getElementById('pDate');
        if (pDateEl && typeof getTodayFormatted === 'function') pDateEl.value = getTodayFormatted();
        applyLanguage();
        applyDarkModeState();
        applyCompactMedicalHistoryLayout();
        renderFounderDeletedNoticeOnAuthScreen();
        _bindFounderCodeGeneratorButtons();
    } catch (e) {}

    if (typeof auth === 'undefined' || !auth || typeof auth.onAuthStateChanged !== 'function') {
        const authScreen = document.getElementById('authScreen');
        if (authScreen) authScreen.style.setProperty('display', 'flex', 'important');
        return;
    }

    auth.onAuthStateChanged(async user => {
        const activScreen = document.getElementById('activationScreen');
        const appCont = document.getElementById('appContainer');
        const authScreen = document.getElementById('authScreen');

        try {
            if (user) {
                if (window._isCreatingNewAccount) return;

                const userEmailLower = user.email ? user.email.toLowerCase() : '';
                const isFounderUser = isFounderAccountRecord({ email: userEmailLower }, user.uid);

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
                    } catch (e) {}
                }

                currentUserId = user.uid;
                let dataOwnerUid = user.uid;
                if (typeof isUserSecretary !== 'undefined') isUserSecretary = false;

                try {
                    const directDoc = await db.collection('network_hierarchy').doc(user.uid).get();
                    if (directDoc.exists && directDoc.data().role === 'Secretary Node' && directDoc.data().doctorUid) {
                        dataOwnerUid = directDoc.data().doctorUid;
                        sessionStorage.setItem('target_doctor_uid', dataOwnerUid);
                        if (typeof isUserSecretary !== 'undefined') isUserSecretary = true;
                    } else if (!directDoc.exists || directDoc.data().role !== 'Client Node') {
                        const secQuery = await db.collection('network_hierarchy').where('secretaryEmail', '==', userEmailLower).get();
                        if (!secQuery.empty) {
                            const doctorDoc = secQuery.docs[0];
                            const docData = doctorDoc.data();
                            dataOwnerUid = docData.doctorUid || doctorDoc.id;
                            sessionStorage.setItem('target_doctor_uid', dataOwnerUid);
                            if (typeof isUserSecretary !== 'undefined') isUserSecretary = true;
                        } else {
                            sessionStorage.setItem('target_doctor_uid', user.uid);
                        }
                    } else {
                        sessionStorage.setItem('target_doctor_uid', user.uid);
                    }
                } catch (e) {
                    sessionStorage.setItem('target_doctor_uid', user.uid);
                }

                clearSharedRxCacheOnAccountSwitch(dataOwnerUid);
                if (typeof currentDoctorRxImage !== 'undefined') {
                    currentDoctorRxImage = loadRxTemplateForOwner(dataOwnerUid);
                }

                const cachedOwnerAvatar = localStorage.getItem('clinic_doctor_avatar_' + dataOwnerUid) || '';
                if (cachedOwnerAvatar) {
                    renderDoctorHeaderAvatarImage(cachedOwnerAvatar);
                }

                if (!isFounderUser) {
                    startAccountDeletionWatcher(user.uid, userEmailLower);
                }

                subscribeToDoctorAvatarRealtime(dataOwnerUid);
                await loadDoctorBranding(dataOwnerUid);

                if (typeof trashBin !== 'undefined') {
                    trashBin = JSON.parse(localStorage.getItem('clinic_trash_' + dataOwnerUid)) || [];
                }

                if (typeof patientsListenerUnsubscribe !== 'undefined' && patientsListenerUnsubscribe) {
                    patientsListenerUnsubscribe();
                }

                if (typeof db !== 'undefined' && db) {
                    db.collection('users_data').doc(dataOwnerUid).get({ source: 'server' }).catch(() => db.collection('users_data').doc(dataOwnerUid).get()).then(doc => {
                        if (doc.exists) {
                            const data = doc.data() || {};
                            const av = data.doctorAvatarBase64 || data.avatarUrl || localStorage.getItem('clinic_doctor_avatar_' + dataOwnerUid) || '';
                            if (av) {
                                localStorage.setItem('clinic_doctor_avatar_' + dataOwnerUid, av);
                                renderDoctorHeaderAvatarImage(av);
                            }
                            if (data.rxImage && typeof currentDoctorRxImage !== 'undefined') {
                                currentDoctorRxImage = data.rxImage;
                                localStorage.setItem(getRxImageStorageKey(dataOwnerUid), data.rxImage);
                            }
                            if (data.rxLayout) {
                                saveRxLayoutForOwner(dataOwnerUid, data.rxLayout);
                            }
                            if (data.rxPaperSize) {
                                localStorage.setItem(getRxPaperSizeStorageKey(dataOwnerUid), data.rxPaperSize);
                            }
                            if (typeof medicalDict !== 'undefined') {
                                medicalDict = (data.dictionary && typeof data.dictionary === 'object') ? data.dictionary : {};
                                localStorage.setItem('clinic_dict', JSON.stringify(medicalDict));
                                localStorage.setItem('clinic_dict_' + dataOwnerUid, JSON.stringify(medicalDict));
                                localStorage.setItem('clinic_dict_initialized_' + dataOwnerUid, 'true');
                            }
                            if (typeof trashBin !== 'undefined') {
                                trashBin = Array.isArray(data.trashBin) ? data.trashBin : [];
                                localStorage.setItem('clinic_trash_' + dataOwnerUid, JSON.stringify(trashBin));
                            }
                            if (data.secretaryAccount && typeof secretaryAccount !== 'undefined') {
                                secretaryAccount = data.secretaryAccount;
                                localStorage.setItem('clinic_sec_account', JSON.stringify(secretaryAccount));
                            }
                            if (data.specialtyConfig && typeof specialtyConfig !== 'undefined') {
                                specialtyConfig = data.specialtyConfig;
                                localStorage.setItem('clinic_specialty_config', JSON.stringify(specialtyConfig));
                            }
                        } else {
                            ensureEmptyDictionaryForNewAccount(dataOwnerUid);
                        }
                    }).catch(() => {});

                    patientsListenerUnsubscribe = db.collection('users_data').doc(dataOwnerUid).collection('patients')
                        .onSnapshot(snapshot => {
                            let cloudPatients = [];
                            snapshot.forEach(doc => cloudPatients.push(doc.data()));
                            if (typeof patients !== 'undefined') patients = cloudPatients;
                        }, () => {});
                }

                if (isFounderUser) {
                    setupFounderInterfaceAfterAuth();
                } else {
                    await checkUserSubscriptionStatus(user.uid, typeof isUserSecretary !== 'undefined' ? isUserSecretary : false);
                }
                updateFounderStorageVisibility();
            } else {
                if (window._isCreatingNewAccount) return;
                if (typeof patientsListenerUnsubscribe !== 'undefined' && patientsListenerUnsubscribe) patientsListenerUnsubscribe();
                if (typeof _doctorHeaderAvatarUnsubscribe === 'function') {
                    try { _doctorHeaderAvatarUnsubscribe(); } catch (e) {}
                    _doctorHeaderAvatarUnsubscribe = null;
                }
                if (typeof _accountDeletionWatcherUnsubscribe === 'function') {
                    try { _accountDeletionWatcherUnsubscribe(); } catch (e) {}
                    _accountDeletionWatcherUnsubscribe = null;
                }
                clearSharedRxCacheOnAccountSwitch();
                if (typeof currentDoctorRxImage !== 'undefined') currentDoctorRxImage = '';
                renderDoctorHeaderAvatarImage('');
                if (typeof currentUserId !== 'undefined') currentUserId = null;
                if (typeof isUserSecretary !== 'undefined') isUserSecretary = false;
                if (typeof isSubscriptionExpired !== 'undefined') isSubscriptionExpired = false;
                sessionStorage.removeItem('target_doctor_uid');
                if (activScreen) activScreen.style.setProperty('display', 'none', 'important');
                if (appCont) appCont.style.setProperty('display', 'none', 'important');
                if (authScreen) authScreen.style.setProperty('display', 'flex', 'important');
                renderFounderDeletedNoticeOnAuthScreen();
                updateFounderStorageVisibility();
            }
        } catch (err) {
            if (user) {
                forceOpenAppContainerImmediately(isFounderAccountRecord({ email: user.email || '' }, user.uid) ? 'founder' : 'viewer');
            } else if (authScreen) {
                authScreen.style.setProperty('display', 'flex', 'important');
            }
        }
    });

    if (typeof initDraggableElements === 'function') initDraggableElements();
    if (typeof loadSavedRxLayout === 'function') loadSavedRxLayout();
});

async function loadDoctorBranding(ownerUid) {
    try {
        if (!ownerUid || typeof db === 'undefined' || !db) return;
        const docRef = await resolveSubscriberHierarchyDocRef(ownerUid);
        const snap = docRef ? await docRef.get({ source: 'server' }).catch(() => docRef.get()) : null;
        const usersSnap = await db.collection('users_data').doc(String(ownerUid)).get({ source: 'server' }).catch(() => db.collection('users_data').doc(String(ownerUid)).get().catch(() => null));

        const hData = (snap && snap.exists) ? (snap.data() || {}) : {};
        const uData = (usersSnap && usersSnap.exists) ? (usersSnap.data() || {}) : {};

        const isFounderAccount = isFounderAccountRecord(hData, ownerUid);
        const resolvedName = isFounderAccount
            ? (hData.doctorName || uData.doctorName || 'Dr. Mustafa Qais')
            : (hData.doctorName || hData.name || hData.displayName || uData.doctorName || 'حساب طبيب');

        applySubscriberHeaderBrand(resolvedName, ownerUid);

        const avatarVal = hData.doctorAvatarBase64 || hData.avatarUrl || uData.doctorAvatarBase64 || uData.avatarUrl || localStorage.getItem('clinic_doctor_avatar_' + ownerUid) || '';
        if (avatarVal) {
            try { localStorage.setItem('clinic_doctor_avatar_' + ownerUid, avatarVal); } catch (e) {}
            renderDoctorHeaderAvatarImage(avatarVal);
        } else {
            renderDoctorHeaderAvatarImage('');
        }
    } catch (e) {}
}

async function checkUserSubscriptionStatus(uid, isSecretary = false) {
    let expiryDateStr = localStorage.getItem('sub_expiry_' + uid);
    let isActivatedFlag = localStorage.getItem('sub_activated_' + uid) === 'true';

    if (navigator.onLine && typeof db !== 'undefined' && db) {
        try {
            const docRef = await resolveSubscriberHierarchyDocRef(uid);
            if (docRef) {
                const docSnap = await docRef.get({ source: 'server' }).catch(() => docRef.get());
                if (docSnap.exists) {
                    const data = docSnap.data() || {};
                    if (isFounderAccountRecord(data, uid)) {
                        setupFounderInterfaceAfterAuth();
                        return;
                    }

                    const hasValidExpiry = Boolean(data.expiryDate) && new Date(data.expiryDate).getTime() > Date.now();
                    isActivatedFlag = data.isActivated === true || hasValidExpiry;
                    expiryDateStr = data.expiryDate || null;

                    const subName = data.doctorName || data.name || data.displayName;
                    if (subName && !isCurrentUserFounder()) {
                        applySubscriberHeaderBrand(subName, uid);
                    }

                    if (isActivatedFlag && expiryDateStr) {
                        localStorage.setItem('sub_activated_' + uid, 'true');
                        localStorage.setItem('sub_expiry_' + uid, expiryDateStr);
                    } else {
                        localStorage.removeItem('sub_activated_' + uid);
                        localStorage.removeItem('sub_expiry_' + uid);
                    }
                }
            }
        } catch (e) {}
    }

    if (isSecretary) {
        setupClientInterfaceAfterAuth(expiryDateStr, true);
        return;
    }

    const isStillValid = Boolean(expiryDateStr) && new Date().getTime() < new Date(expiryDateStr).getTime();

    if (isActivatedFlag && isStillValid) {
        const activScreen = document.getElementById('activationScreen');
        if (activScreen) activScreen.style.display = 'none';
        if (typeof isSubscriptionExpired !== 'undefined') isSubscriptionExpired = false;
        setupClientInterfaceAfterAuth(expiryDateStr, false);
    } else if (expiryDateStr && !isStillValid) {
        if (typeof isSubscriptionExpired !== 'undefined') isSubscriptionExpired = true;
        setupReadOnlyModeAfterExpiration(expiryDateStr);
    } else {
        setupViewerModePendingActivation();
    }
}

function setupReadOnlyModeAfterExpiration(expiryDateIso) {
    const authScreen = document.getElementById('authScreen');
    const activScreen = document.getElementById('activationScreen');
    const appCont = document.getElementById('appContainer');
    if (authScreen) authScreen.style.display = 'none';
    if (activScreen) activScreen.style.display = 'none';
    if (appCont) appCont.style.display = 'flex';
    const founderPanel = document.getElementById('founderControlPanel');
    const networkCard = document.getElementById('networkMenuCard');
    const cardPerms = document.getElementById('cardPermissions');
    if (founderPanel) founderPanel.style.display = 'none';
    if (networkCard) networkCard.style.display = 'none';
    if (cardPerms) cardPerms.style.display = 'none';
    showAllCardsForDoctor();

    const cardNewPat = document.getElementById('cardNewPatient');
    if (cardNewPat) {
        cardNewPat.classList.add('disabled-card');
        cardNewPat.onclick = function () {
            alert('⚠️ انتهت صلاحية الاشتراك. يرجى التواصل مع إدارة النظام (المؤسس) لتجديد الاشتراك وتفعيله فوراً.');
            openSupportModal();
        };
    }

    const banner = document.getElementById('subStatusBanner');
    const titleEl = document.getElementById('subBannerTitle');
    const textEl = document.getElementById('subBannerText');
    if (banner) {
        banner.style.display = 'flex';
        banner.className = 'sub-status-banner expired';
    }
    if (titleEl) titleEl.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> انتهت صلاحية الاشتراك - وضع القراءة فقط';
    if (textEl) textEl.innerText = 'انتهى اشتراكك. يمكنك تصفح الأرشيف وقراءة الملفات والتقارير أو التواصل مع المؤسس لتجديد الاشتراك.';

    restorePreviousScreenState();
}

function setupFounderInterfaceAfterAuth() {
    if (typeof isSubscriptionExpired !== 'undefined') isSubscriptionExpired = false;
    const authScreen = document.getElementById('authScreen');
    const activScreen = document.getElementById('activationScreen');
    const appCont = document.getElementById('appContainer');
    if (authScreen) authScreen.style.display = 'none';
    if (activScreen) activScreen.style.display = 'none';
    if (appCont) appCont.style.display = 'flex';

    const founderPanel = document.getElementById('founderControlPanel');
    const networkCard = document.getElementById('networkMenuCard');
    const cardPerms = document.getElementById('cardPermissions');
    const banner = document.getElementById('subStatusBanner');
    if (founderPanel) founderPanel.style.display = 'block';
    if (networkCard) networkCard.style.display = 'flex';
    if (cardPerms) cardPerms.style.display = 'flex';
    if (banner) banner.style.display = 'none';
    if (typeof isUserSecretary !== 'undefined') isUserSecretary = false;

    _bindFounderCodeGeneratorButtons();

    const cardNewPat = document.getElementById('cardNewPatient');
    if (cardNewPat) {
        cardNewPat.classList.remove('disabled-card');
        cardNewPat.onclick = function () {
            const title = (typeof translations !== 'undefined' && typeof currentLang !== 'undefined' && translations[currentLang]) ? translations[currentLang].newPatient : 'إضافة مريض';
            const sub = (typeof translations !== 'undefined' && typeof currentLang !== 'undefined' && translations[currentLang]) ? translations[currentLang].newPatientSub : '';
            navigateTo('addPatientScreen', title, sub);
        };
    }

    restorePreviousScreenState();
    checkMandatoryMonthlyBackup();
    updateFounderStorageVisibility();
}

function setupClientInterfaceAfterAuth(expiryDateIso, isSecretary = false) {
    if (typeof isSubscriptionExpired !== 'undefined') isSubscriptionExpired = false;
    const authScreen = document.getElementById('authScreen');
    const activScreen = document.getElementById('activationScreen');
    const appCont = document.getElementById('appContainer');
    if (authScreen) authScreen.style.display = 'none';
    if (activScreen) activScreen.style.display = 'none';
    if (appCont) appCont.style.display = 'flex';

    const founderPanel = document.getElementById('founderControlPanel');
    const networkCard = document.getElementById('networkMenuCard');
    if (founderPanel) founderPanel.style.display = 'none';
    if (networkCard) networkCard.style.display = 'none';

    const cardNewPat = document.getElementById('cardNewPatient');
    if (cardNewPat) {
        cardNewPat.classList.remove('disabled-card');
        cardNewPat.onclick = function () {
            const title = (typeof translations !== 'undefined' && typeof currentLang !== 'undefined' && translations[currentLang]) ? translations[currentLang].newPatient : 'إضافة مريض';
            const sub = (typeof translations !== 'undefined' && typeof currentLang !== 'undefined' && translations[currentLang]) ? translations[currentLang].newPatientSub : '';
            navigateTo('addPatientScreen', title, sub);
        };
    }

    if (isSecretary) {
        if (typeof isUserSecretary !== 'undefined') isUserSecretary = true;
        ['cardPermissions', 'cardRxTemplate', 'cardSpecialtiesDashboard', 'cardDict', 'cardAnalytics', 'cardBackup', 'cardTrash', 'cardSettings', 'subStatusBanner'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
    } else {
        if (typeof isUserSecretary !== 'undefined') isUserSecretary = false;
        const cp = document.getElementById('cardPermissions');
        if (cp) cp.style.display = 'flex';
        showAllCardsForDoctor();
    }

    if (expiryDateIso && !isSecretary) {
        const diffDays = Math.ceil((new Date(expiryDateIso).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
        const banner = document.getElementById('subStatusBanner');
        const titleEl = document.getElementById('subBannerTitle');
        const textEl = document.getElementById('subBannerText');
        if (banner) {
            banner.style.display = 'flex';
            banner.className = 'sub-status-banner';
        }
        if (titleEl) titleEl.innerHTML = '<i class="fa-solid fa-circle-check"></i> حالة الاشتراك';
        if (textEl) textEl.innerText = 'لديك ' + diffDays + ' يوم(اً) متبقياً في اشتراكك الحالي.';
    }

    restorePreviousScreenState();
    if (!isSecretary) checkMandatoryMonthlyBackup();
    updateFounderStorageVisibility();
}

function checkMandatoryMonthlyBackup() {
    const today = new Date();
    const todayDateStr = getTodayFormatted();
    if (today.getDate() === 1 && localStorage.getItem('last_mandatory_backup_date') !== todayDateStr) {
        const modal = document.getElementById('mandatoryBackupModal');
        if (modal) modal.style.display = 'flex';
    }
}

function executeMandatoryBackup() {
    exportJsonBackup();
    localStorage.setItem('last_mandatory_backup_date', getTodayFormatted());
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
    const ownerUid = getActiveRxOwnerUid();
    const savedOwnerBrand = (ownerUid && ownerUid !== 'guest') ? localStorage.getItem(getSubscriberBrandStorageKey(ownerUid)) : '';
    const customBrandName = savedOwnerBrand || (!isCurrentUserFounder() ? localStorage.getItem('clinic_custom_brand_name') : '') || "نظام عيادة ماستر";
    const savedTitle = sessionStorage.getItem('header_title') || customBrandName;
    const defaultSub = (typeof translations !== 'undefined' && typeof currentLang !== 'undefined' && translations[currentLang]) ? translations[currentLang].headerSub : 'Cloud Secure Dashboard';
    const savedSub = sessionStorage.getItem('header_sub') || defaultSub;
    const savedPatientId = sessionStorage.getItem('current_patient_id');

    if (savedScreen && savedScreen !== 'mainScreen' && document.getElementById(savedScreen)) {
        if (typeof isUserSecretary !== 'undefined' && isUserSecretary && ['rxTemplateScreen', 'specialtiesDashboardScreen', 'dictScreen', 'analyticsScreen', 'backupScreen', 'trashScreen', 'settingsScreen', 'permissionsScreen'].includes(savedScreen)) {
            navigateTo('mainScreen', customBrandName, defaultSub, false);
            return;
        }
        if (savedScreen === 'medicalRecordScreen' && savedPatientId && typeof openMedicalRecord === 'function') {
            openMedicalRecord(Number(savedPatientId), false);
        } else {
            navigateTo(savedScreen, savedTitle, savedSub, false);
        }
    } else {
        navigateTo('mainScreen', customBrandName, defaultSub, false);
    }
}

function getTodayFormatted() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function showAllCardsForDoctor() {
    ['cardNewPatient', 'cardArchive', 'cardRxTemplate', 'cardSpecialtiesDashboard', 'cardDict', 'cardAnalytics', 'cardBackup', 'cardTrash', 'cardSettings', 'cardPermissions'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'flex';
    });
}

function openNetworkHierarchy() {
    navigateTo('networkScreen', 'قاعدة بيانات المشتركين', 'إدارة الاشتراكات والتجديد المركزي');
    const container = document.getElementById('networkTreeContainer');
    const gridContainer = document.getElementById('subscribersGridContainer');

    if (container) container.innerHTML = '<p style="text-align:center; color:#64748b;">جاري تحميل المشتركين...</p>';
    if (gridContainer) gridContainer.innerHTML = '';

    if (!navigator.onLine || typeof db === 'undefined' || !db) {
        if (container) container.innerHTML = '<p style="text-align:center; color:#b91c1c;">الاتصال بالإنترنت مطلوب.</p>';
        return;
    }

    return db.collection('network_hierarchy').get().then(snapshot => {
        if (snapshot.empty) {
            if (container) container.innerHTML = '<p style="text-align:center; color:#64748b;">لا يوجد مشتركين حالياً.</p>';
            if (typeof window.renderSubscribersIconsGrid === 'function') window.renderSubscribersIconsGrid([]);
            return;
        }

        let usersList = [];
        snapshot.forEach(doc => {
            let data = doc.data() || {};
            if (data.deletedByFounder === true || data.isDeleted === true || data.accountStatus === 'deleted') return;
            if (data.role === 'Secretary Node') return;

            data.uid = doc.id;
            data.id = doc.id;

            const isFounderRow = isFounderAccountRecord(data, doc.id);
            data.isFounderAccount = isFounderRow;
            data.name = data.doctorName || data.name || data.displayName || (isFounderRow ? 'حساب المؤسس' : (data.email || 'حساب طبيب'));

            if (isFounderRow) {
                data.isUnlimitedFounder = true;
                data.calculatedDaysLeft = 999999;
                data.remainingDays = null;
                data.expiryDate = null;
                data.statusBadgeText = 'صلاحية دائمة (مؤسس)';
            } else {
                let daysLeft = 0;
                if (data.isActivated !== false && data.expiryDate) {
                    let diffTime = new Date(data.expiryDate).getTime() - new Date().getTime();
                    daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                    if (daysLeft < 0) daysLeft = 0;
                }
                data.calculatedDaysLeft = daysLeft;
                data.remainingDays = daysLeft;
            }

            usersList.push(data);
        });

        usersList.sort((a, b) => {
            if (a.isFounderAccount && !b.isFounderAccount) return -1;
            if (!a.isFounderAccount && b.isFounderAccount) return 1;
            return a.calculatedDaysLeft - b.calculatedDaysLeft;
        });

        if (container) container.innerHTML = '';
        if (typeof window.renderSubscribersIconsGrid === 'function') {
            window.renderSubscribersIconsGrid(usersList);
        }
    }).catch(() => {
        if (container) container.innerHTML = '<p style="text-align:center; color:#b91c1c;">خطأ في تحميل بيانات المشتركين.</p>';
    });
}

function updateFounderStorageVisibility() {
    const box = document.getElementById("founderStorageBox");
    if (!box) return;
    const isFounder = isCurrentUserFounder();
    box.style.display = isFounder ? "block" : "none";
    if (isFounder) {
        _bindFounderCodeGeneratorButtons();
    }
}

function autoSaveMedicalRecord() {}

function showMainMenu() {
    const ownerUid = getActiveRxOwnerUid();
    const savedOwnerBrand = (ownerUid && ownerUid !== 'guest') ? localStorage.getItem(getSubscriberBrandStorageKey(ownerUid)) : '';
    const customBrandName = savedOwnerBrand || (!isCurrentUserFounder() ? localStorage.getItem('clinic_custom_brand_name') : '') || "نظام عيادة ماستر";
    const subTxt = (typeof translations !== 'undefined' && typeof currentLang !== 'undefined' && translations[currentLang]) ? translations[currentLang].headerSub : 'Cloud Secure Dashboard';
    navigateTo('mainScreen', customBrandName, subTxt);
}

// ==========================================
// Permanent Subscriber Avatar Binding & Persistence Patch
// ==========================================
(function () {
    function _extractTargetSubscriberFromModal() {
        const modal = document.getElementById('subscriberDetailsModal');
        if (!modal) return { uid: '', email: '', name: '' };

        let uid = window.targetNodeUidForAvatar || window.targetNodeUidForNameEdit || window.selectedSubscriberUid || '';
        let email = window.targetNodeEmailForAvatar || '';
        let name = '';

        const textLines = (modal.innerText || '')
            .split('\n')
            .map(s => s.trim())
            .filter(Boolean);

        for (const line of textLines) {
            const emailMatch = line.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
            if (!email && emailMatch) email = emailMatch[0].trim();
            if (!name && (line.startsWith('الاسم:') || line.startsWith('الاسم :'))) {
                name = line.replace(/^الاسم\s*:\s*/i, '').trim();
            }
        }

        if (!name) {
            const hEl = modal.querySelector('h2, h3, h4');
            if (hEl && hEl.textContent.trim()) name = hEl.textContent.trim();
        }

        return { uid: String(uid || '').trim(), email: String(email || '').trim(), name: String(name || '').trim() };
    }

    async function _resolveSubscriberUidAndRef(rawUid, rawEmail) {
        let uid = String(rawUid || '').trim();
        const email = String(rawEmail || '').trim().toLowerCase();

        if (!uid && email && typeof db !== 'undefined' && db) {
            const q = await db.collection('network_hierarchy').where('email', '==', email).limit(1).get().catch(() => null);
            if (q && !q.empty) uid = q.docs[0].id;
        }

        const docRef = uid ? await resolveSubscriberHierarchyDocRef(uid, email) : null;
        const resolvedUid = (docRef && docRef.id) ? docRef.id : uid;
        return { uid: resolvedUid, docRef };
    }

    function _bindModalAvatarButtonDirectly() {
        const modal = document.getElementById('subscriberDetailsModal');
        if (!modal) return;

        const info = _extractTargetSubscriberFromModal();
        const buttons = modal.querySelectorAll('button');
        buttons.forEach(btn => {
            const txt = (btn.textContent || '').replace(/\s+/g, ' ').trim();
            if (txt.includes('إضافة') && txt.includes('صورة')) {
                btn.onclick = async function (e) {
                    if (e) {
                        e.preventDefault();
                        e.stopPropagation();
                    }
                    const currentInfo = _extractTargetSubscriberFromModal();
                    const resolved = await _resolveSubscriberUidAndRef(currentInfo.uid, currentInfo.email);
                    promptFounderUploadAvatar(resolved.uid || currentInfo.uid, currentInfo.name, currentInfo.email);
                };
            }
        });

        if (info.uid || info.email) {
            _resolveSubscriberUidAndRef(info.uid, info.email).then(async ({ uid, docRef }) => {
                if (!uid || typeof db === 'undefined' || !db) return;
                const hSnap = docRef ? await docRef.get({ source: 'server' }).catch(() => docRef.get()) : null;
                const uSnap = await db.collection('users_data').doc(uid).get({ source: 'server' }).catch(() => db.collection('users_data').doc(uid).get().catch(() => null));
                const hData = (hSnap && hSnap.exists) ? (hSnap.data() || {}) : {};
                const uData = (uSnap && uSnap.exists) ? (uSnap.data() || {}) : {};
                const avatar = hData.doctorAvatarBase64 || hData.avatarUrl || uData.doctorAvatarBase64 || uData.avatarUrl || localStorage.getItem('clinic_doctor_avatar_' + uid) || '';
                if (!avatar) return;

                try { localStorage.setItem('clinic_doctor_avatar_' + uid, avatar); } catch (e) {}

                const topCircleImg = modal.querySelector('img');
                if (topCircleImg) {
                    topCircleImg.src = avatar;
                    topCircleImg.style.display = 'block';
                    topCircleImg.style.width = '100%';
                    topCircleImg.style.height = '100%';
                    topCircleImg.style.borderRadius = '50%';
                    topCircleImg.style.objectFit = 'cover';
                }
            }).catch(() => {});
        }
    }

    const _origOpenNetwork = window.openNetworkHierarchy;
    if (typeof _origOpenNetwork === 'function') {
        window.openNetworkHierarchy = async function () {
            await _origOpenNetwork.apply(this, arguments);
            if (!navigator.onLine || typeof db === 'undefined' || !db) return;

            try {
                const [hSnap, uSnap] = await Promise.all([
                    db.collection('network_hierarchy').get({ source: 'server' }).catch(() => db.collection('network_hierarchy').get()),
                    db.collection('users_data').get({ source: 'server' }).catch(() => db.collection('users_data').get())
                ]);

                const avatarByEmail = {};

                if (uSnap) {
                    uSnap.forEach(doc => {
                        const d = doc.data() || {};
                        const av = d.doctorAvatarBase64 || d.avatarUrl || '';
                        if (av) {
                            try { localStorage.setItem('clinic_doctor_avatar_' + doc.id, av); } catch (e) {}
                        }
                    });
                }

                if (hSnap) {
                    hSnap.forEach(doc => {
                        const d = doc.data() || {};
                        const av = d.doctorAvatarBase64 || d.avatarUrl || localStorage.getItem('clinic_doctor_avatar_' + doc.id) || '';
                        if (av) {
                            if (d.email) avatarByEmail[String(d.email).toLowerCase()] = av;
                            try { localStorage.setItem('clinic_doctor_avatar_' + doc.id, av); } catch (e) {}
                        }
                    });
                }

                const networkScreen = document.getElementById('networkScreen');
                if (!networkScreen) return;

                const cards = networkScreen.querySelectorAll('div, button, li, tr');
                cards.forEach(card => {
                    const txt = card.innerText || '';
                    let matchedAvatar = '';

                    for (const [em, av] of Object.entries(avatarByEmail)) {
                        if (em && txt.toLowerCase().includes(em)) {
                            matchedAvatar = av;
                            break;
                        }
                    }

                    if (matchedAvatar) {
                        const img = card.querySelector('img');
                        if (img) {
                            img.src = matchedAvatar;
                            img.style.display = 'block';
                            img.style.objectFit = 'cover';
                            img.style.borderRadius = '50%';
                        }
                    }
                });
            } catch (e) {}
        };
    }

    document.addEventListener('click', function () {
        setTimeout(_bindModalAvatarButtonDirectly, 80);
    }, true);
})();

// ==========================================
// Fix: Save & Open Medical Record Navigation
// ==========================================
(function () {
    function _readNewPatientFormValues() {
        const getVal = (id) => {
            const el = document.getElementById(id);
            return el ? String(el.value || '').trim() : '';
        };

        const name = getVal('pName') || getVal('patientName') || getVal('newPatientName');
        const age = getVal('pAge') || getVal('patientAge');
        const gender = getVal('pGender') || getVal('patientGender') || 'Male';
        const city = getVal('pCity') || getVal('patientCity');
        const marital = getVal('pMarital') || getVal('patientMarital') || 'Single';
        const job = getVal('pJob') || getVal('patientJob') || 'Other';
        const phone = getVal('pPhone') || getVal('patientPhone');
        const date = getVal('pDate') || getVal('visitDate') || (typeof getTodayFormatted === 'function' ? getTodayFormatted() : new Date().toISOString().slice(0, 10));

        return { name, age, gender, city, marital, job, phone, date };
    }

    async function saveAndOpenPatientRecord(event) {
        if (event && typeof event.preventDefault === 'function') {
            event.preventDefault();
        }

        if (typeof isSubscriptionExpired !== 'undefined' && isSubscriptionExpired && !isCurrentUserFounder()) {
            alert('⚠️ الحساب حالياً في وضع المشاهدة ولا يسمح بإضافة ملف مريض قبل التفعيل.');
            return;
        }

        const form = _readNewPatientFormValues();
        if (!form.name) {
            alert('⚠️ يرجى إدخال اسم المريض أولاً.');
            const nameInput = document.getElementById('pName') || document.getElementById('patientName');
            if (nameInput) nameInput.focus();
            return;
        }

        const ownerUid = typeof getActiveRxOwnerUid === 'function' ? getActiveRxOwnerUid() : '';
        if (!ownerUid || ownerUid === 'guest') {
            alert('⚠️ يرجى تسجيل الدخول أولاً.');
            return;
        }

        const newPatient = {
            id: Date.now(),
            name: form.name,
            age: form.age,
            gender: form.gender,
            city: form.city,
            maritalStatus: form.marital,
            occupation: form.job,
            phone: form.phone,
            date: form.date,
            createdAt: new Date().toISOString(),
            visits: []
        };

        if (typeof patients !== 'undefined' && Array.isArray(patients)) {
            const existingIdx = patients.findIndex(p => Number(p.id) === Number(newPatient.id));
            if (existingIdx !== -1) patients[existingIdx] = newPatient;
            else patients.unshift(newPatient);
        }

        if (typeof currentPatientId !== 'undefined') {
            currentPatientId = newPatient.id;
        }
        try {
            sessionStorage.setItem('current_patient_id', String(newPatient.id));
        } catch (e) {}

        if (typeof savePatientToCloudAndLocal === 'function') {
            try {
                savePatientToCloudAndLocal(newPatient);
            } catch (e) {}
        } else if (navigator.onLine && typeof db !== 'undefined' && db) {
            db.collection('users_data').doc(ownerUid).collection('patients').doc(String(newPatient.id)).set(newPatient, { merge: true }).catch(() => {});
        }

        if (typeof openMedicalRecord === 'function') {
            openMedicalRecord(newPatient.id, true);
        } else if (typeof navigateTo === 'function') {
            navigateTo('medicalRecordScreen', newPatient.name, 'سجل المريض الطبي', true);
        }
    }

    function _bindSaveAndOpenButtons() {
        const screen = document.getElementById('addPatientScreen');
        if (!screen) return;

        const buttons = screen.querySelectorAll('button');
        buttons.forEach(btn => {
            const txt = (btn.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
            if (
                btn.id === 'saveAndOpenBtn' ||
                btn.id === 'savePatientBtn' ||
                txt.includes('save & open') ||
                txt.includes('medical record') ||
                txt.includes('حفظ')
            ) {
                btn.type = 'button';
                btn.onclick = saveAndOpenPatientRecord;
            }
        });
    }

    window.saveAndOpenPatient = saveAndOpenPatientRecord;
    window.saveNewPatient = saveAndOpenPatientRecord;
    window.handleSaveAndOpenPatient = saveAndOpenPatientRecord;

    const _origNavigateTo = window.navigateTo;
    if (typeof _origNavigateTo === 'function') {
        window.navigateTo = function (screenId) {
            const res = _origNavigateTo.apply(this, arguments);
            if (screenId === 'addPatientScreen') {
                setTimeout(_bindSaveAndOpenButtons, 40);
            }
            return res;
        };
    }

    document.addEventListener('DOMContentLoaded', () => {
        setTimeout(_bindSaveAndOpenButtons, 100);
    });
    document.addEventListener('click', () => {
        if (document.getElementById('addPatientScreen') && document.getElementById('addPatientScreen').style.display !== 'none') {
            _bindSaveAndOpenButtons();
        }
    }, true);
})();
