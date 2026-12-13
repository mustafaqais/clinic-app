// ==========================================
// Clinic Master System - Part 1: Core, Auth, Subscriptions & Management (v17.95)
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

function isFounderAccountRecord(accountData = {}, uid = '') {
    const founderMail = (typeof FOUNDER_EMAIL !== 'undefined') ? String(FOUNDER_EMAIL).trim().toLowerCase() : "admin@clinic.com";
    const knownFounderEmails = [founderMail, "qqasim714@gmail.com", "musqaqa009@gmail.com"];
    const emailVal = String(accountData.email || accountData.userEmail || '').trim().toLowerCase();
    const roleVal = String(accountData.role || '').trim().toLowerCase();

    if (roleVal === 'founder') return true;
    if (emailVal && knownFounderEmails.includes(emailVal)) return true;
    if (uid && currentUserId && String(uid) === String(currentUserId) && isCurrentUserFounder()) {
        return true;
    }
    return false;
}

function applyFounderExceptionToDetailsModal(accountData = {}, uid = '') {
    const isTargetFounder = isFounderAccountRecord(accountData, uid);
    if (!isTargetFounder) return;

    const modal = document.getElementById('subscriberDetailsModal');
    if (!modal) return;

    const allNodes = modal.querySelectorAll('div, span, p, button, section, h4, strong, b');
    allNodes.forEach(el => {
        if (el.children.length === 0) {
            const rawText = (el.textContent || '').replace(/\s+/g, ' ').trim();
            if (!rawText) return;

            if (rawText.includes('متبقي') || rawText.includes('الأيام المتبقية') || rawText.includes('تاريخ الانتهاء') || rawText.includes('منتهي')) {
                const parentCard = el.closest('div, p, li');
                if (parentCard && parentCard.children.length <= 2 && (parentCard.textContent || '').includes('الأيام المتبقية')) {
                    parentCard.style.display = 'none';
                } else if (parentCard && parentCard.children.length <= 2 && (parentCard.textContent || '').includes('تاريخ الانتهاء')) {
                    parentCard.style.display = 'none';
                } else {
                    el.textContent = 'حساب المؤسس • صلاحية دائمة (غير محدود)';
                    el.style.background = '#dcfce7';
                    el.style.color = '#166534';
                    el.style.fontWeight = '800';
                }
            }

            if (rawText === 'حساب المؤسس') {
                el.textContent = 'حساب المؤسس (صلاحية دائمة)';
            }

            if (
                rawText.includes('+ أسبوع') ||
                rawText.includes('+ أسبوعين') ||
                rawText.includes('+ سنة') ||
                rawText.includes('تجديد الاشتراك') ||
                rawText.includes('حذف الحساب')
            ) {
                const btnOrSection = el.tagName === 'BUTTON' ? el : el.closest('button');
                if (btnOrSection) {
                    btnOrSection.style.display = 'none';
                } else if (rawText.includes('تجديد الاشتراك')) {
                    const secBox = el.closest('div');
                    if (secBox && secBox.parentElement) {
                        secBox.style.display = 'none';
                        if (secBox.nextElementSibling && secBox.nextElementSibling.querySelector('button')) {
                            secBox.nextElementSibling.style.display = 'none';
                        }
                    }
                }
            }
        }
    });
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
    } catch (e) {
        console.warn('Reset new account storage warning:', e);
    }

    if (typeof patients !== 'undefined') patients = [];
    if (typeof trashBin !== 'undefined') trashBin = [];
    if (typeof currentPatientId !== 'undefined') currentPatientId = null;
    if (typeof currentDoctorRxImage !== 'undefined') currentDoctorRxImage = '';
    if (typeof medicalDict !== 'undefined') {
        medicalDict = {};
    }
    if (typeof secretaryAccount !== 'undefined') {
        secretaryAccount = { email: '', password: '' };
    }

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

    if (mode === 'viewer') {
        if (typeof setupViewerModePendingActivation === 'function') {
            setupViewerModePendingActivation();
        }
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
// Subscriber Brand Name & Subscription Lock State Isolation
// ==========================================
function getSubscriberBrandStorageKey(uid = getActiveRxOwnerUid()) {
    return `clinic_custom_brand_name_${uid || 'guest'}`;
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
            createdBy: currentUserId || 'founder',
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

    const uid = (typeof auth !== 'undefined' && auth && auth.currentUser && auth.currentUser.uid) || currentUserId;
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
    isSubscriptionExpired = true;
    isUserSecretary = false;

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

// ==========================================
// Account-Isolated RX & Cache Helpers per ownerUid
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
    } catch (e) {
        console.warn('Account cache cleanup warning:', e);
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

        const activeOwnerUid = sessionStorage.getItem('target_doctor_uid') || currentUserId;
        if (activeOwnerUid && String(activeOwnerUid) === String(resolvedUid)) {
            renderDoctorHeaderAvatarImage(compressedBase64);
        }

        if (statusEl) {
            statusEl.innerHTML = '✅ تم حفظ الصورة في حساب الدكتور وستبقى محفوظة حتى بعد تسجيل الخروج!';
        }

        setTimeout(() => {
            closeFounderUploadAvatarModal();
            openNetworkHierarchy();
        }, 500);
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
    if (!currentUserId || !navigator.onLine || isSubscriptionExpired) return;
    const ownerUid = getActiveRxOwnerUid();
    if (!ownerUid || ownerUid === 'guest') return;

    patients.forEach(patient => {
        db.collection('users_data').doc(ownerUid).collection('patients').doc(String(patient.id)).set(patient)
            .catch(err => console.log("Sync error:", err));
    });

    const accountRxImage = localStorage.getItem(getRxImageStorageKey(ownerUid)) || '';
    const accountRxLayout = getRxLayoutForOwner(ownerUid);
    const accountPaperSize = localStorage.getItem(getRxPaperSizeStorageKey(ownerUid)) || 'a4';
    const accountAvatar = localStorage.getItem('clinic_doctor_avatar_' + ownerUid) || '';

    const syncPayload = {
        rxImage: accountRxImage,
        rxLayout: accountRxLayout,
        rxPaperSize: accountPaperSize,
        dictionary: medicalDict,
        trashBin: trashBin,
        secretaryAccount: secretaryAccount,
        specialtyConfig: specialtyConfig,
        updatedAt: new Date().toISOString()
    };
    if (accountAvatar) {
        syncPayload.doctorAvatarBase64 = accountAvatar;
        syncPayload.avatarUrl = accountAvatar;
    }

    db.collection('users_data').doc(ownerUid).set(syncPayload, { merge: true }).catch(err => console.log("Settings sync error:", err));
}

let screenHistory = ['mainScreen'];

function navigateTo(screenId, title = null, sub = 'Cloud Secure Dashboard', saveState = true) {
    if (!isSubscriptionExpired) {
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
                if (el.tagName === 'SELECT') {
                    el.selectedIndex = 0;
                } else {
                    el.value = '';
                }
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
    if (!isSubscriptionExpired) {
        autoSaveMedicalRecord();
    }
    if (screenHistory.length > 1) {
        screenHistory.pop();
        const prevScreen = screenHistory[screenHistory.length - 1];

        hideAllScreensInner();
        document.getElementById(prevScreen).style.display = 'block';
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

            document.getElementById('headerTitle').innerText = customBrandName;
            document.getElementById('headerSub').innerText = translations[currentLang].headerSub;
            sessionStorage.setItem('header_title', customBrandName);
            sessionStorage.setItem('header_sub', translations[currentLang].headerSub);
            sessionStorage.removeItem('current_patient_id');
            currentPatientId = null;
            if (isCurrentUserFounder()) {
                _bindFounderCodeGeneratorButtons();
            }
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
    if (document.getElementById('subscriberDetailsModal') && document.getElementById('subscriberDetailsModal').style.display === 'flex') {
        if (typeof closeSubscriberDetailsModal === 'function') closeSubscriberDetailsModal();
        return;
    }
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
    _bindFounderCodeGeneratorButtons();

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
            if (window._isCreatingNewAccount) {
                return;
            }

            const userEmailLower = user.email ? user.email.toLowerCase() : '';
            const founderMail = (typeof FOUNDER_EMAIL !== 'undefined') ? FOUNDER_EMAIL.toLowerCase() : "admin@clinic.com";
            const isFounderUser = userEmailLower === founderMail || userEmailLower === "qqasim714@gmail.com" || userEmailLower === "musqaqa009@gmail.com";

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

            currentUserId = user.uid;
            let dataOwnerUid = user.uid;
            isUserSecretary = false;

            try {
                const directDoc = await db.collection('network_hierarchy').doc(user.uid).get();
                if (directDoc.exists && directDoc.data().role === 'Secretary Node' && directDoc.data().doctorUid) {
                    dataOwnerUid = directDoc.data().doctorUid;
                    sessionStorage.setItem('target_doctor_uid', dataOwnerUid);
                    isUserSecretary = true;
                } else if (!directDoc.exists || directDoc.data().role !== 'Client Node') {
                    const secQuery = await db.collection('network_hierarchy').where('secretaryEmail', '==', userEmailLower).get();
                    if (!secQuery.empty) {
                        const doctorDoc = secQuery.docs[0];
                        const docData = doctorDoc.data();
                        dataOwnerUid = docData.doctorUid || doctorDoc.id;
                        sessionStorage.setItem('target_doctor_uid', dataOwnerUid);
                        isUserSecretary = true;
                    } else {
                        sessionStorage.setItem('target_doctor_uid', user.uid);
                    }
                } else {
                    sessionStorage.setItem('target_doctor_uid', user.uid);
                }
            } catch (e) {
                console.log("Secretary query error:", e);
                sessionStorage.setItem('target_doctor_uid', user.uid);
            }

            clearSharedRxCacheOnAccountSwitch(dataOwnerUid);
            currentDoctorRxImage = loadRxTemplateForOwner(dataOwnerUid);

            const cachedOwnerAvatar = localStorage.getItem('clinic_doctor_avatar_' + dataOwnerUid) || '';
            if (cachedOwnerAvatar) {
                renderDoctorHeaderAvatarImage(cachedOwnerAvatar);
            }

            if (!isFounderUser) {
                startAccountDeletionWatcher(user.uid, userEmailLower);
            }

            subscribeToDoctorAvatarRealtime(dataOwnerUid);
            await loadDoctorBranding(dataOwnerUid);

            trashBin = JSON.parse(localStorage.getItem('clinic_trash_' + dataOwnerUid)) || [];

            if (patientsListenerUnsubscribe) {
                patientsListenerUnsubscribe();
            }

            db.collection('users_data').doc(dataOwnerUid).get({ source: 'server' }).catch(() => db.collection('users_data').doc(dataOwnerUid).get()).then(doc => {
                if (doc.exists) {
                    const data = doc.data();
                    const av = data.doctorAvatarBase64 || data.avatarUrl || localStorage.getItem('clinic_doctor_avatar_' + dataOwnerUid) || '';
                    if (av) {
                        localStorage.setItem('clinic_doctor_avatar_' + dataOwnerUid, av);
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
                    if (data.dictionary && typeof data.dictionary === 'object') {
                        medicalDict = data.dictionary;
                    } else {
                        medicalDict = {};
                    }
                    localStorage.setItem('clinic_dict', JSON.stringify(medicalDict));
                    localStorage.setItem('clinic_dict_' + dataOwnerUid, JSON.stringify(medicalDict));
                    localStorage.setItem('clinic_dict_initialized_' + dataOwnerUid, 'true');

                    if (Array.isArray(data.trashBin)) {
                        trashBin = data.trashBin;
                    } else {
                        trashBin = [];
                    }
                    localStorage.setItem('clinic_trash_' + dataOwnerUid, JSON.stringify(trashBin));

                    if (data.secretaryAccount) {
                        secretaryAccount = data.secretaryAccount;
                        localStorage.setItem('clinic_sec_account', JSON.stringify(secretaryAccount));
                    } else {
                        secretaryAccount = { email: '', password: '' };
                        localStorage.removeItem('clinic_sec_account');
                    }
                    if (data.specialtyConfig) {
                        specialtyConfig = data.specialtyConfig;
                        localStorage.setItem('clinic_specialty_config', JSON.stringify(specialtyConfig));
                    }
                } else {
                    ensureEmptyDictionaryForNewAccount(dataOwnerUid);
                    medicalDict = {};
                    trashBin = [];
                    secretaryAccount = { email: '', password: '' };
                    localStorage.setItem('clinic_dict', JSON.stringify({}));
                    localStorage.setItem('clinic_dict_' + dataOwnerUid, JSON.stringify({}));
                    localStorage.setItem('clinic_trash_' + dataOwnerUid, JSON.stringify([]));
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
                await checkUserSubscriptionStatus(user.uid, isUserSecretary);
            }
            updateFounderStorageVisibility();
        } else {
            if (window._isCreatingNewAccount) {
                return;
            }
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
            if (activScreen) activScreen.style.setProperty('display', 'none', 'important');
            if (appCont) appCont.style.setProperty('display', 'none', 'important');
            if (authScreen) authScreen.style.setProperty('display', 'flex', 'important');
            renderFounderDeletedNoticeOnAuthScreen();
            updateFounderStorageVisibility();
        }
    });

    initDraggableElements();
    loadSavedRxLayout();
});

async function loadDoctorBranding(ownerUid) {
    try {
        if (!ownerUid || !db) return;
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
    } catch (e) {
        console.log("Branding load error:", e);
    }
}

async function resolveSubscriberHierarchyDocRef(targetUid, targetEmail = '') {
    if (!db || !targetUid) return null;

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
        } catch (e) {
            console.log(e);
        }
    }

    if (isSecretary) {
        setupClientInterfaceAfterAuth(expiryDateStr, true);
        return;
    }

    const isStillValid = Boolean(expiryDateStr) && new Date().getTime() < new Date(expiryDateStr).getTime();

    if (isActivatedFlag && isStillValid) {
        const activScreen = document.getElementById('activationScreen');
        if (activScreen) activScreen.style.display = 'none';
        isSubscriptionExpired = false;
        setupClientInterfaceAfterAuth(expiryDateStr, false);
    } else if (expiryDateStr && !isStillValid) {
        isSubscriptionExpired = true;
        setupReadOnlyModeAfterExpiration(expiryDateStr);
    } else {
        setupViewerModePendingActivation();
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

    _bindFounderCodeGeneratorButtons();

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
        banner.className = 'sub-status-banner';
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
    const ownerUid = getActiveRxOwnerUid();
    const savedOwnerBrand = (ownerUid && ownerUid !== 'guest') ? localStorage.getItem(getSubscriberBrandStorageKey(ownerUid)) : '';
    const customBrandName = savedOwnerBrand || (!isCurrentUserFounder() ? localStorage.getItem('clinic_custom_brand_name') : '') || "نظام عيادة ماستر";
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
    if (!currentUserId || isSubscriptionExpired) {
        if (isSubscriptionExpired) {
            alert('⚠️ التطبيق في وضع المشاهدة ولا يسمح بإدخال أو حفظ ملف مريض قبل تفعيل الحساب.');
        }
        return;
    }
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
    const accountAvatar = localStorage.getItem('clinic_doctor_avatar_' + ownerUid) || '';

    localStorage.setItem('clinic_dict', JSON.stringify(medicalDict));
    localStorage.setItem('clinic_dict_' + ownerUid, JSON.stringify(medicalDict));
    if (medicalDict && typeof medicalDict === 'object' && Object.keys(medicalDict).length > 0) {
        localStorage.setItem('clinic_dict_initialized_' + ownerUid, 'true');
    }
    localStorage.setItem('clinic_sec_account', JSON.stringify(secretaryAccount));
    localStorage.setItem('clinic_specialty_config', JSON.stringify(specialtyConfig));

    if (navigator.onLine) {
        const settingsPayload = {
            rxImage: accountRxImage,
            rxLayout: accountRxLayout,
            rxPaperSize: accountPaperSize,
            dictionary: medicalDict,
            secretaryAccount: secretaryAccount,
            specialtyConfig: specialtyConfig,
            updatedAt: new Date().toISOString()
        };
        if (accountAvatar) {
            settingsPayload.doctorAvatarBase64 = accountAvatar;
            settingsPayload.avatarUrl = accountAvatar;
        }

        db.collection('users_data').doc(ownerUid).set(settingsPayload, { merge: true }).catch(err => console.log("Settings save error:", err));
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

async function handleAuthSubmit(event) {
    if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
    }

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
        window._isCreatingNewAccount = true;
        isUserSecretary = false;
        isSubscriptionExpired = true;
        const phone = document.getElementById('regPhoneInput') ? document.getElementById('regPhoneInput').value.trim() : identifier;

        try {
            const res = await auth.createUserWithEmailAndPassword(finalEmail, pass);
            pendingUserPass = pass;
            currentUserId = res.user.uid;
            isUserSecretary = false;
            sessionStorage.setItem('target_doctor_uid', currentUserId);
            resetAllStateForBrandNewAccount(currentUserId);
            ensureEmptyDictionaryForNewAccount(currentUserId);

            const isNewFounder = isFounderAccountRecord({ email: finalEmail }, currentUserId);

            if (!isNewFounder) {
                localStorage.removeItem('sub_activated_' + res.user.uid);
                localStorage.removeItem('sub_expiry_' + res.user.uid);
                showAllCardsForDoctor();
                setupViewerModePendingActivation();
            } else {
                forceOpenAppContainerImmediately('founder');
            }

            try {
                await db.collection('deleted_accounts').doc(currentUserId).delete().catch(() => {});

                if (isNewFounder) {
                    await db.collection('network_hierarchy').doc(currentUserId).set({
                        uid: currentUserId,
                        email: finalEmail.toLowerCase(),
                        phone: phone || identifier,
                        password: pass,
                        role: 'Founder',
                        isActivated: true,
                        deletedByFounder: false,
                        doctorName: "حساب المؤسس",
                        createdAt: new Date().toISOString()
                    }, { merge: true });
                } else {
                    await db.collection('network_hierarchy').doc(currentUserId).set({
                        uid: currentUserId,
                        email: finalEmail.toLowerCase(),
                        phone: phone || identifier,
                        password: pass,
                        role: 'Client Node',
                        isActivated: false,
                        deletedByFounder: false,
                        expiryDate: null,
                        doctorName: "حساب طبيب",
                        doctorAvatarBase64: "",
                        avatarUrl: "",
                        createdAt: new Date().toISOString()
                    }, { merge: true });

                    await db.collection('users_data').doc(currentUserId).set({
                        doctorAvatarBase64: "",
                        avatarUrl: "",
                        dictionary: {},
                        trashBin: [],
                        rxImage: "",
                        createdAt: new Date().toISOString()
                    }, { merge: true });
                }
            } catch (err) {
                console.warn("Firestore register warning:", err);
            }

            if (isNewFounder) {
                localStorage.setItem('sub_activated_' + res.user.uid, 'true');
                localStorage.removeItem('sub_expiry_' + res.user.uid);
                setupFounderInterfaceAfterAuth();
            } else {
                isUserSecretary = false;
                startAccountDeletionWatcher(res.user.uid, finalEmail.toLowerCase());
                showAllCardsForDoctor();
                setupViewerModePendingActivation();
            }

            isRegisterMode = false;
            const regBox = document.getElementById('registerPhoneBox');
            if (regBox) regBox.style.display = 'none';
        } catch (err) {
            alert('خطأ في التسجيل: ' + err.message);
        } finally {
            window._isCreatingNewAccount = false;
        }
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
        const isFounderLogin = isFounderAccountRecord({ email: loginEmailLower });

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

                clearSharedRxCacheOnAccountSwitch(dataOwnerUid);
                currentDoctorRxImage = loadRxTemplateForOwner(dataOwnerUid);

                const cachedOwnerAvatar = localStorage.getItem('clinic_doctor_avatar_' + dataOwnerUid) || '';
                if (cachedOwnerAvatar) {
                    renderDoctorHeaderAvatarImage(cachedOwnerAvatar);
                }

                if (!isFounderLogin) {
                    startAccountDeletionWatcher(res.user.uid, loginEmailLower);
                }

                subscribeToDoctorAvatarRealtime(dataOwnerUid);
                await loadDoctorBranding(dataOwnerUid);

                if (isSec) {
                    document.getElementById('authScreen').style.display = 'none';
                    if (document.getElementById('activationScreen')) {
                        document.getElementById('activationScreen').style.display = 'none';
                    }
                    document.getElementById('appContainer').style.display = 'flex';
                    document.getElementById('cardPermissions').style.display = 'none';
                    document.getElementById('subStatusBanner').style.display = 'none';
                    isUserSecretary = true;
                    applySecretaryUIVisibility();
                    restorePreviousScreenState();
                } else if (isFounderLogin) {
                    setupFounderInterfaceAfterAuth();
                } else {
                    await checkUserSubscriptionStatus(res.user.uid, false);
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
        alert('التطبيق في وضع المشاهدة ولا يسمح بتعديل الإعدادات قبل التفعيل.');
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
        alert('التطبيق في وضع المشاهدة ولا يسمح بإجراء تغييرات قبل التفعيل.');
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
        document.getElementById('appContainer').style.setProperty('display', 'none', 'important');
        document.getElementById('authScreen').style.setProperty('display', 'flex', 'important');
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
        version: "17.95",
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
        alert('التطبيق في وضع المشاهدة ولا يسمح باستعادة النسخ الاحتياطية قبل التفعيل.');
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
                        if (medicalDict && Object.keys(medicalDict).length > 0) {
                            localStorage.setItem('clinic_dict_initialized_' + ownerUid, 'true');
                            localStorage.setItem('clinic_dict_' + ownerUid, JSON.stringify(medicalDict));
                        }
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
        alert('التطبيق في وضع المشاهدة ولا يسمح بتعديل القالب قبل التفعيل.');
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

function openNetworkHierarchy() {
    navigateTo('networkScreen', 'قاعدة بيانات المشتركين', 'إدارة الاشتراكات والتجديد المركزي');
    const container = document.getElementById('networkTreeContainer');
    const gridContainer = document.getElementById('subscribersGridContainer');

    if (container) {
        container.innerHTML = '<p style="text-align:center; color:#64748b;">جاري تحميل المشتركين...</p>';
    }
    if (gridContainer) {
        gridContainer.innerHTML = '';
    }

    if (!navigator.onLine) {
        if (container) container.innerHTML = '<p style="text-align:center; color:#b91c1c;">الاتصال بالإنترنت مطلوب.</p>';
        return;
    }

    db.collection('network_hierarchy').get().then(snapshot => {
        if (snapshot.empty) {
            if (container) container.innerHTML = '<p style="text-align:center; color:#64748b;">لا يوجد مشتركين حالياً.</p>';
            if (typeof window.renderSubscribersIconsGrid === 'function') {
                window.renderSubscribersIconsGrid([]);
            }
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

            const secEmail = data.secretaryEmail || data.secretaryPhone || '';
            if (secEmail || data.secretaryPassword) {
                data.secretaryAccount = {
                    name: data.secretaryName || 'حساب سكرتير',
                    email: secEmail,
                    password: data.secretaryPassword || '',
                    active: true
                };
            }

            usersList.push(data);
        });

        usersList.sort((a, b) => {
            if (a.isFounderAccount && !b.isFounderAccount) return -1;
            if (!a.isFounderAccount && b.isFounderAccount) return 1;
            return a.calculatedDaysLeft - b.calculatedDaysLeft;
        });

        if (container) {
            container.innerHTML = '';
            if (typeof renderFounderDoctorAvatarBox === 'function') {
                renderFounderDoctorAvatarBox();
            }
        }

        if (typeof window.renderSubscribersIconsGrid === 'function') {
            window.renderSubscribersIconsGrid(usersList);
        } else if (container) {
            container.innerHTML = '<p style="text-align:center; color:#b91c1c;">تعذر تهيئة شبكة الأيقونات.</p>';
        }
    }).catch(err => {
        if (container) {
            container.innerHTML = '<p style="text-align:center; color:#b91c1c;">خطأ في تحميل بيانات المشتركين.</p>';
        }
        console.error("Network load error:", err);
    });
}

async function founderExtendSubscription(targetUid, daysToAdd, silentRefresh = false, targetEmail = '') {
    if (!navigator.onLine) {
        alert('الاتصال بالإنترنت مطلوب لتجديد الاشتراك.');
        return false;
    }

    try {
        const userDocRef = await resolveSubscriberHierarchyDocRef(targetUid, targetEmail);
        if (!userDocRef) {
            alert('معرف المشترك غير صالح.');
            return false;
        }

        const docSnap = await userDocRef.get();
        if (!docSnap.exists) {
            alert('لم يتم العثور على بيانات هذا المستخدم.');
            return false;
        }

        const userData = docSnap.data() || {};
        if (isFounderAccountRecord(userData, docSnap.id)) {
            alert('ℹ️ حساب المؤسس يملك صلاحية دائمة ولا يحتاج إلى تجديد اشتراك.');
            return false;
        }

        let baseDate = new Date();

        if (userData.expiryDate) {
            const existingExpiryTime = new Date(userData.expiryDate).getTime();
            const nowTime = Date.now();
            if (!Number.isNaN(existingExpiryTime) && existingExpiryTime > nowTime) {
                baseDate = new Date(userData.expiryDate);
            }
        }

        baseDate.setDate(baseDate.getDate() + Number(daysToAdd));
        const newExpiryIso = baseDate.toISOString();
        const resolvedUid = userData.uid || docSnap.id || String(targetUid);

        await userDocRef.set({
            uid: resolvedUid,
            expiryDate: newExpiryIso,
            isActivated: true,
            isSubscriptionExpired: false,
            extendedByFounderAt: new Date().toISOString()
        }, { merge: true });

        try {
            localStorage.setItem('sub_activated_' + resolvedUid, 'true');
            localStorage.setItem('sub_expiry_' + resolvedUid, newExpiryIso);
        } catch (e) {}

        if (!silentRefresh) {
            alert(`✅ تم تفعيل/تجديد الاشتراك بنجاح وإضافة (${daysToAdd} يوم) للمشترك!`);
        }
        openNetworkHierarchy();
        return true;

    } catch (err) {
        alert('خطأ أثناء التجديد: ' + err.message);
        return false;
    }
}

window.renewUserSubscription = async function(uid, days, email = '') {
    if (!uid) return;
    const ok = await founderExtendSubscription(uid, Number(days), true, email);
    if (ok) {
        alert(`✅ تم تفعيل/تجديد الاشتراك وإضافة (${days} يوم) للحساب ${email || uid}.`);
        if (typeof window.closeSubscriberDetailsModal === 'function') {
            window.closeSubscriberDetailsModal();
        }
    }
};

window.updateSubscriberName = async function(uid, newName, email = '') {
    if (!uid || !newName) return;
    if (!navigator.onLine) {
        alert('الاتصال بالإنترنت مطلوب لتحديث الاسم.');
        return;
    }
    try {
        await db.collection('network_hierarchy').doc(String(uid)).set({
            doctorName: String(newName).trim()
        }, { merge: true });
        openNetworkHierarchy();
    } catch (err) {
        alert('خطأ أثناء تحديث الاسم: ' + err.message);
    }
};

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
            doctorName: newName || "حساب طبيب"
        }, { merge: true });

        closeFounderEditNameModal();
        alert('تم تحديث اسم الطبيب/العيادة بنجاح!');
        openNetworkHierarchy();
    } catch (e) {
        alert('خطأ أثناء التحديث: ' + e.message);
    }
}

function promptFounderDeleteNode(nodeUid, nodeEmail) {
    if (isFounderAccountRecord({ email: nodeEmail }, nodeUid)) {
        alert('⚠️ لا يمكن حذف حساب المؤسس.');
        return;
    }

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

async function executeFounderDeleteAccount(directUid = null, directEmail = null) {
    if (directUid) {
        targetNodeUidToDelete = directUid;
    }
    if (directEmail !== null && directEmail !== undefined) {
        targetNodeEmailToDelete = directEmail;
    }

    if (isFounderAccountRecord({ email: targetNodeEmailToDelete }, targetNodeUidToDelete)) {
        alert('⚠️ لا يمكن حذف حساب المؤسس.');
        return;
    }

    const passInput = document.getElementById('founderConfirmPassInput');
    let inputPass = passInput ? passInput.value : "";

    if (!inputPass && !isCurrentUserFounder()) {
        return;
    }

    if (!inputPass && isCurrentUserFounder()) {
        const founderDoc = await db.collection('network_hierarchy').doc(currentUserId).get().catch(() => null);
        const storedFounderPass = founderDoc && founderDoc.exists ? founderDoc.data().password : '';
        if (storedFounderPass) {
            const entered = prompt('أدخل كلمة مرور المؤسس لتأكيد حذف الحساب:');
            if (!entered) return;
            inputPass = entered;
        }
    }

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

        try {
            localStorage.removeItem('clinic_doctor_avatar_' + targetUid);
            localStorage.removeItem('clinic_doctor_avatar');
        } catch (e) {}

        const authRes = await invokeCloudDeleteAuthUser(targetUid, targetEmail);

        closeFounderDeleteModal();
        if (typeof window.closeSubscriberDetailsModal === 'function') {
            window.closeSubscriberDetailsModal();
        }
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
window.executeFounderDeleteAccount = executeFounderDeleteAccount;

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
    return cleanEmail === founderMail || cleanEmail === "qqasim714@gmail.com" || cleanEmail === "musqaqa009@gmail.com";
}

function updateFounderStorageVisibility() {
    const box = document.getElementById("founderStorageBox");
    if (!box) return;
    const isFounder = isCurrentUserFounder();
    box.style.display = isFounder ? "block" : "none";
    if (isFounder) {
        _bindFounderCodeGeneratorButtons();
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

function autoSaveMedicalRecord() {}

function showMainMenu() {
    const ownerUid = getActiveRxOwnerUid();
    const savedOwnerBrand = (ownerUid && ownerUid !== 'guest') ? localStorage.getItem(getSubscriberBrandStorageKey(ownerUid)) : '';
    const customBrandName = savedOwnerBrand || (!isCurrentUserFounder() ? localStorage.getItem('clinic_custom_brand_name') : '') || "نظام عيادة ماستر";
    navigateTo('mainScreen', customBrandName, translations[currentLang].headerSub);
}

// ==========================================
// Hard Guard: Keep Medical Dictionary Empty for Brand-New Accounts
// ==========================================
const _origSaveSettingsToCloudAndLocalForDict = saveSettingsToCloudAndLocal;
saveSettingsToCloudAndLocal = function () {
    const uid = getActiveRxOwnerUid();
    if (uid && uid !== 'guest' && typeof medicalDict !== 'undefined' && medicalDict && Object.keys(medicalDict).length > 0) {
        try {
            localStorage.setItem('clinic_dict_initialized_' + uid, 'true');
            localStorage.setItem('clinic_dict_' + uid, JSON.stringify(medicalDict));
        } catch (e) {}
    }
    return _origSaveSettingsToCloudAndLocalForDict.apply(this, arguments);
};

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
            if (!email && emailMatch) {
                email = emailMatch[0].trim();
            }
            if (!name && (line.startsWith('الاسم:') || line.startsWith('الاسم :'))) {
                name = line.replace(/^الاسم\s*:\s*/i, '').trim();
            }
        }

        if (!name) {
            const hEl = modal.querySelector('h2, h3, h4');
            if (hEl && hEl.textContent.trim()) {
                name = hEl.textContent.trim();
            }
        }

        return { uid: String(uid || '').trim(), email: String(email || '').trim(), name: String(name || '').trim() };
    }

    async function _resolveSubscriberUidAndRef(rawUid, rawEmail) {
        let uid = String(rawUid || '').trim();
        const email = String(rawEmail || '').trim().toLowerCase();

        if (!uid && email && typeof db !== 'undefined' && db) {
            const q = await db.collection('network_hierarchy').where('email', '==', email).limit(1).get().catch(() => null);
            if (q && !q.empty) {
                uid = q.docs[0].id;
            }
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
                } else {
                    const topAvatarBox = modal.querySelector('.rounded-full, .avatar, [class*="avatar"]');
                    if (topAvatarBox) {
                        topAvatarBox.innerHTML = `<img src="${avatar}" alt="Avatar" style="width:100%;height:100%;border-radius:50%;object-fit:cover;display:block;">`;
                    }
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

                const avatarByUid = {};
                const avatarByEmail = {};

                if (uSnap) {
                    uSnap.forEach(doc => {
                        const d = doc.data() || {};
                        const av = d.doctorAvatarBase64 || d.avatarUrl || '';
                        if (av) {
                            avatarByUid[doc.id] = av;
                            try { localStorage.setItem('clinic_doctor_avatar_' + doc.id, av); } catch (e) {}
                        }
                    });
                }

                if (hSnap) {
                    hSnap.forEach(doc => {
                        const d = doc.data() || {};
                        const av = d.doctorAvatarBase64 || d.avatarUrl || avatarByUid[doc.id] || '';
                        if (av) {
                            avatarByUid[doc.id] = av;
                            if (d.uid) avatarByUid[d.uid] = av;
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
                        } else {
                            const badge = card.querySelector('.avatar, .rounded-full, [class*="avatar"]');
                            if (badge && badge.children.length === 0) {
                                badge.innerHTML = `<img src="${matchedAvatar}" alt="Doctor" style="width:100%;height:100%;border-radius:50%;object-fit:cover;display:block;">`;
                            }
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
