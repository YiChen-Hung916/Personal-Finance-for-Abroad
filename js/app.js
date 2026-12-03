import { t } from './i18n.js';
import { firebaseConfig } from './firebase-config.js';

import {
  myConfirmationPage,
  getMyPendingConfirmations,
  saveMyConfirmation
} from './myconfirmation.js';

import {
  receiptPage
} from './receipt.js';

import {
  receiptDetailPage
} from './receiptdetail.js';

import {
  receiptDraftsPage
} from './receiptdraft.js';

import {
  pendingPage,
  getAllPendingReceipts,
  groupPendingByUser,
  attachPendingReminderInfo,
  getPendingReminderClass,
  getPendingReminderText
} from './pending.js';

import {
  mismatchPage,
  mismatchDetailPage,
  unmatchedTransactionDetailPage,
  getUnresolvedMismatches,
  mismatchDashboardCardHtml,
  bindMismatchViewButtons
} from './mismatch.js';

import {
  historyPage
} from './history.js';

import {
  getFxReference,
  buildFxDisplay
} from './fx.js';

import {
  cardsPage
} from './cards.js';

import {
  managementPage
} from './management.js';

import {
  productDetailPage
} from './productdetail.js';

import {
  promotionsPage
} from './promotions.js';

import {
  transferPage,
  transferDetailPage,
  getMyPendingTransfers,
  confirmTransfer
} from './transfer.js';

import {
  refundPage,
  refundDetailPage,
  getMyPendingRefunds
} from './refund.js';

import {
  authorizedUserRelatedPage
} from './authorizeduserrelated.js';

import {
  authorizedUserUnmatchedPage
} from './authorizeduserunmatched.js';

import {
  initializeApp
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';

import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';

import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  serverTimestamp,
  query,
  orderBy
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';


// ======================================================
// Firebase
// ======================================================

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);
const googleProvider = new GoogleAuthProvider();


// ======================================================
// App state
// ======================================================

let lang = localStorage.getItem('ff-lang') || 'zh-TW';

let currentUser = null;
let currentRole = null;
let currentProfile = null;


// ======================================================
// DOM
// ======================================================

const login = document.querySelector('#loginView');
const app = document.querySelector('#appView');
const page = document.querySelector('#page');
const drawer = document.querySelector('#drawer');

const authMessage = document.querySelector('#authMessage');
const googleLoginButton = document.querySelector('#googleLogin');


// ======================================================
// Helpers
// ======================================================

function money(v, c = 'USD') {
  return `${c} ${Number(v).toFixed(2)}`;
}

// ======================================================
// Dashboard FX Reference
// ======================================================

function dashboardFxReferenceHtml(
  fxDisplay,
  network
) {

  if (!fxDisplay) {
    return '';
  }


  const networkLabel =
    String(
      network || ''
    ).trim() ||
    fxDisplay.source ||
    'FX';


  return `
    <div
      style="
        margin-top: 6px;
        font-size: 0.9rem;
        line-height: 1.45;
      "
    >

      <div>
        <strong>
          ${escapeHtml(networkLabel)}
        </strong>

        <span class="muted">
          ${
            lang === 'zh-TW'
              ? `參考日期：${escapeHtml(
                  fxDisplay.formattedReferenceDate
                )}`
              : `Reference date: ${escapeHtml(
                  fxDisplay.formattedReferenceDate
                )}`
          }
        </span>
      </div>


      <div>
  ${Number(
    fxDisplay.foreignAmount
  ).toLocaleString(
    'en-US',
    {
      maximumFractionDigits: 2
    }
  )}
  ${escapeHtml(
    fxDisplay.currency
  )}
  ≈
  ${escapeHtml(
    fxDisplay.formattedConvertedAmount
  )}
  ${escapeHtml(
    fxDisplay.homeCurrency
  )}
</div>


<div>
  1
  ${escapeHtml(
    fxDisplay.currency
  )}
  ≈
  ${escapeHtml(
    fxDisplay.formattedRate
  )}
  ${escapeHtml(
    fxDisplay.homeCurrency
  )}

  <span class="muted">
    （${escapeHtml(
      fxDisplay.sourceLabel
    )}）
  </span>
</div>

    </div>
  `;
}


async function loadDashboardFxReference({
  receipt,
  container
}) {

  if (
    !receipt ||
    !container
  ) {
    return;
  }


  const referenceRate =
    container.querySelector(
      '.dashboard-reference-rate'
    );


  if (!referenceRate) {
    return;
  }


  const currency =
    String(
      receipt.currency || ''
    )
      .trim()
      .toUpperCase();


  const network =
    receipt.cardSnapshot?.network ||
    '';


  // No FX for:
  // - cash
  // - TWD receipt
  // - missing currency
  // - missing historical card network
  if (
    receipt.paymentMethod !== 'card' ||
    !currency ||
    currency === 'TWD' ||
    !network
  ) {

    referenceRate.innerHTML = '';
    referenceRate.dataset.fxAvailable =
      'false';

    return;
  }


  referenceRate.innerHTML = `
    <span class="muted">
      ${
        lang === 'zh-TW'
          ? '正在載入參考匯率…'
          : 'Loading reference rate…'
      }
    </span>
  `;


  try {

    const fxReference =
      await getFxReference({
        purchaseDate:
          receipt.purchaseDate,

        currency,

        network
      });


    if (!fxReference.available) {

      referenceRate.innerHTML = `
        <span class="muted">
          ${
            lang === 'zh-TW'
              ? '此明細日期目前沒有可用的參考匯率。'
              : 'No reference rate is available for this transaction date.'
          }
        </span>
      `;

      referenceRate.dataset.fxAvailable =
        'false';

      return;
    }


    const fxDisplay =
      buildFxDisplay(
        fxReference,
        receipt.total
      );


    if (!fxDisplay) {

      referenceRate.innerHTML = '';

      referenceRate.dataset.fxAvailable =
        'false';

      return;
    }


    referenceRate.innerHTML =
      dashboardFxReferenceHtml(
        fxDisplay,
        network
      );


    referenceRate.dataset.fxAvailable =
      'true';


  } catch (error) {

    console.error(
      'Failed to load Dashboard FX reference:',
      error
    );


    referenceRate.innerHTML = `
      <span class="muted">
        ${
          lang === 'zh-TW'
            ? '目前無法載入參考匯率。'
            : 'Unable to load the reference rate.'
        }
      </span>
    `;


    referenceRate.dataset.fxAvailable =
      'false';
  }
}

function resetLoginView() {
  login.querySelector('h1').textContent =
    'Personal Finance for Abroad';

  login.querySelector('p').textContent =
    lang === 'zh-TW'
      ? '私人家庭財務核對系統'
      : 'Private family finance reconciliation system';

  googleLoginButton.hidden = false;

  googleLoginButton.textContent =
    lang === 'zh-TW'
      ? '使用 Google 登入'
      : 'Sign in with Google';

  authMessage.innerHTML = '';
}

function showAccessDenied() {
  login.hidden = false;
  app.hidden = true;

  login.querySelector('h1').textContent =
    lang === 'zh-TW'
      ? '無權存取'
      : 'Access Denied';

  login.querySelector('p').textContent =
    lang === 'zh-TW'
      ? '此 Google 帳號尚未獲得 Personal Finance for Abroad 的使用權限。'
      : 'This Google account is not authorized to use Personal Finance for Abroad.';

  googleLoginButton.hidden = true;

  authMessage.innerHTML = `
    <button id="deniedSignOut" class="primary">
      ${
        lang === 'zh-TW'
          ? '登出並使用其他帳號'
          : 'Sign out and use another account'
      }
    </button>
  `;

  document.querySelector('#deniedSignOut').onclick = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Sign-out error:', error);
    }
  };
}


// ======================================================
// Menu
// ======================================================

function menu(role) {
  const owner = role === 'owner';

  const roleMenu = owner
    ? `
      <a href="#new-receipt">
        ＋ ${t('newReceipt', lang)}
      </a>

      <a href="#transfer">
  ＋ ${
    lang === 'zh-TW'
      ? '記錄轉帳'
      : 'Record Transfer'
  }
</a>

<a href="#refund">
  ＋ ${
    lang === 'zh-TW'
      ? '記錄退款'
      : 'Record Refund'
  }
</a>

<a href="#receipt-drafts">
  ${
    lang === 'zh-TW'
      ? '草稿'
      : 'Drafts'
  }
</a>

      <a href="#pending">
        ${t('pendingAll', lang)}
      </a>

      <a href="#my-confirmations">
  ${
    lang === 'zh-TW'
      ? '需要確認'
      : 'Confirmations'
  }
</a>
      
      <a href="#mismatches">
  ${
    lang === 'zh-TW'
      ? '需要處理'
      : 'Needs Attention'
  }
</a>

      <a href="#history">
        ${t('history', lang)}
      </a>

      <a href="#promotions">
        ${t('promos', lang)}
      </a>

      <hr>

      <a href="#cards">
        Cards & Accounts
      </a>
      
      <a href="#management">
        Data Management
      </a>
    `
    : `
      <a href="#my-confirmations">
  ${
    lang === 'zh-TW'
      ? '需要確認'
      : 'Confirmations'
  }
</a>

      <a href="#related">
  ${
    lang === 'zh-TW'
      ? '我的相關收據'
      : 'My Related Receipts'
  }
</a>

      <a href="#transfer">
        ＋ ${
    lang === 'zh-TW'
      ? '記錄轉帳'
      : 'Record Transfer'
  }
      </a>

      <a href="#unmatched">
  ＋ ${
    lang === 'zh-TW'
      ? '回報未找到的交易'
      : 'Report Unmatched Transaction'
  }
</a>

      <a href="#history">
        ${t('history', lang)}
      </a>
    `;

  return `
    <a href="#dashboard">
      ${t('dashboard', lang)}
    </a>

    ${roleMenu}

    <hr>

    <button id="signOutBtn" class="menu-link">
      ${lang === 'zh-TW' ? '登出' : 'Sign Out'}
    </button>
  `;
}

function bindMenuEvents() {
  const signOutButton = document.querySelector('#signOutBtn');

  if (signOutButton) {
    signOutButton.onclick = async () => {
      try {
        await signOut(auth);
        drawer.hidden = true;
        location.hash = '';
      } catch (error) {
        console.error('Sign-out error:', error);
      }
    };
  }
}

function renderMenu() {
  if (!currentRole) {
    drawer.innerHTML = '';
    return;
  }

  drawer.innerHTML = menu(currentRole);
  bindMenuEvents();
}


// ======================================================
// Dashboard Recent Activity
// ======================================================
//
// Activity events are derived from existing data.
//
// Receipt confirmation:
//   confirmations/{uid}.confirmedAt
//
// Transfer:
//   createdAt   -> outgoing transfer recorded
//   confirmedAt -> incoming transfer reported
//
// Refund:
//   createdAt   -> refund recorded
//   confirmedAt -> refund reported
//
// No separate activity collection is created.
// ======================================================


function dashboardActivityTimestampMs(
  value
) {

  if (!value) {
    return 0;
  }


  if (
    typeof value.toMillis ===
    'function'
  ) {
    return value.toMillis();
  }


  if (
    typeof value.toDate ===
    'function'
  ) {
    return value
      .toDate()
      .getTime();
  }


  if (
    typeof value.seconds ===
    'number'
  ) {
    return (
      value.seconds * 1000
    );
  }


  const parsed =
    new Date(value)
      .getTime();


  return Number.isFinite(parsed)
    ? parsed
    : 0;
}


// ======================================================
// Activity Date / Time
// ======================================================

function dashboardActivityDateTime(
  value
) {

  const ms =
    dashboardActivityTimestampMs(
      value
    );


  if (!ms) {
    return '—';
  }


  const date =
    new Date(ms);


  if (lang === 'zh-TW') {

    return date.toLocaleString(
      'zh-TW',
      {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }
    );
  }


  return date.toLocaleString(
    'en-US',
    {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    }
  );
}


// ======================================================
// Load Dashboard Activities
// ======================================================

async function getDashboardRecentActivities() {

  const activities = [];


  // ==================================================
  // 1. Receipt confirmations
  // ==================================================

  try {

    const receiptsSnapshot =
      await getDocs(
        collection(
          db,
          'receipts'
        )
      );


    for (
      const receiptDoc
      of receiptsSnapshot.docs
    ) {

      const receipt = {
        id:
          receiptDoc.id,

        ...receiptDoc.data()
      };


      try {

        const confirmationsSnapshot =
          await getDocs(
            collection(
              db,
              'receipts',
              receipt.id,
              'confirmations'
            )
          );


        confirmationsSnapshot.docs
          .forEach(
            confirmationDoc => {

              const confirmation =
                confirmationDoc.data();


              if (
                !confirmation.confirmedAt
              ) {
                return;
              }


              activities.push({

                type:
                  'receipt-confirmed',

                timestamp:
                  confirmation
                    .confirmedAt,

                timestampMs:
                  dashboardActivityTimestampMs(
                    confirmation
                      .confirmedAt
                  ),

                title:
                  lang === 'zh-TW'
                    ? '收據已回報確認'
                    : 'Receipt Confirmed',

                detail:
                  [
                    receipt.store ||
                      '—',

                    money(
                      receipt.total || 0,
                      receipt.currency ||
                        ''
                    )
                  ]
                    .filter(Boolean)
                    .join(' · '),

                status:
                  confirmation.hasMismatch
                    ? (
                        lang === 'zh-TW'
                          ? '回報不符'
                          : 'Mismatch'
                      )
                    : (
                        lang === 'zh-TW'
                          ? '確認相符'
                          : 'Matched'
                      ),

                href:
                  `#receipt-detail/${
                    receipt.id
                  }`
              });
            }
          );


      } catch (error) {

        console.error(
          `Failed to load confirmations for Receipt ${receipt.id}:`,
          error
        );
      }
    }


  } catch (error) {

    console.error(
      'Failed to load Receipt activities:',
      error
    );
  }


  // ==================================================
  // 2. Transfers
  // ==================================================

  try {

    const transfersSnapshot =
      await getDocs(
        collection(
          db,
          'transfers'
        )
      );


    transfersSnapshot.docs
      .forEach(
        transferDoc => {

          const transfer = {
            id:
              transferDoc.id,

            ...transferDoc.data()
          };


          // ------------------------------------------
          // Transfer created = outgoing activity
          // ------------------------------------------

          if (transfer.createdAt) {

            activities.push({

              type:
                'transfer-out',

              timestamp:
                transfer.createdAt,

              timestampMs:
                dashboardActivityTimestampMs(
                  transfer.createdAt
                ),

              title:
                lang === 'zh-TW'
                  ? '轉帳 · 轉出'
                  : 'Transfer · Sent',

              detail:
                `${
                  escapeHtml(
                    transfer.senderName ||
                    '—'
                  )
                } → ${
                  escapeHtml(
                    transfer.receiverName ||
                    '—'
                  )
                } · ${
                  money(
                    transfer.amount || 0,
                    transfer.currency ||
                      ''
                  )
                }`,

              status:
                transfer.status ===
                'pending'
                  ? (
                      lang === 'zh-TW'
                        ? '等待確認'
                        : 'Pending'
                    )
                  : (
                      lang === 'zh-TW'
                        ? '已記錄'
                        : 'Recorded'
                    ),

              href:
                `#transfer-detail/${
                  transfer.id
                }`
            });
          }


          // ------------------------------------------
          // Receiver reported transfer
          // = incoming activity
          // ------------------------------------------

          if (transfer.confirmedAt) {

            activities.push({

              type:
                'transfer-in',

              timestamp:
                transfer.confirmedAt,

              timestampMs:
                dashboardActivityTimestampMs(
                  transfer.confirmedAt
                ),

              title:
                lang === 'zh-TW'
                  ? '轉帳 · 轉入回報'
                  : 'Transfer · Received',

              detail:
                `${
                  escapeHtml(
                    transfer.senderName ||
                    '—'
                  )
                } → ${
                  escapeHtml(
                    transfer.receiverName ||
                    '—'
                  )
                } · ${
                  money(
                    transfer.reportedAmount ??
                    transfer.amount ??
                    0,
                    transfer.currency ||
                      ''
                  )
                }`,

              status:
                transfer.status ===
                'mismatch'
                  ? (
                      lang === 'zh-TW'
                        ? '金額不符'
                        : 'Mismatch'
                    )
                  : (
                      lang === 'zh-TW'
                        ? '確認收到'
                        : 'Received'
                    ),

              href:
                `#transfer-detail/${
                  transfer.id
                }`
            });
          }
        }
      );


  } catch (error) {

    console.error(
      'Failed to load Transfer activities:',
      error
    );
  }


  // ==================================================
  // 3. Refunds
  // ==================================================

  try {

    const refundsSnapshot =
      await getDocs(
        collection(
          db,
          'refunds'
        )
      );


    refundsSnapshot.docs
      .forEach(
        refundDoc => {

          const refund = {
            id:
              refundDoc.id,

            ...refundDoc.data()
          };


          // ------------------------------------------
          // Refund created
          // ------------------------------------------

          if (refund.createdAt) {

            activities.push({

              type:
                'refund-created',

              timestamp:
                refund.createdAt,

              timestampMs:
                dashboardActivityTimestampMs(
                  refund.createdAt
                ),

              title:
                lang === 'zh-TW'
                  ? '新增退款'
                  : 'Refund Recorded',

              detail:
                `${
                  escapeHtml(
                    refund.store || '—'
                  )
                } · ${
                  money(
                    refund.amount || 0,
                    refund.currency ||
                      ''
                  )
                }`,

              status:
                refund.status ===
                'pending'
                  ? (
                      lang === 'zh-TW'
                        ? '等待退款'
                        : 'Waiting'
                    )
                  : (
                      lang === 'zh-TW'
                        ? '已記錄'
                        : 'Recorded'
                    ),

              href:
                `#refund-detail/${
                  refund.id
                }`
            });
          }


          // ------------------------------------------
          // Refund reported / confirmed
          // ------------------------------------------

          if (refund.confirmedAt) {

            activities.push({

              type:
                'refund-confirmed',

              timestamp:
                refund.confirmedAt,

              timestampMs:
                dashboardActivityTimestampMs(
                  refund.confirmedAt
                ),

              title:
                lang === 'zh-TW'
                  ? '退款已回報'
                  : 'Refund Reported',

              detail:
                `${
                  escapeHtml(
                    refund.store || '—'
                  )
                } · ${
                  money(
                    refund.reportedAmount ??
                    refund.amount ??
                    0,
                    refund.reportedCurrency ||
                    refund.currency ||
                    ''
                  )
                }`,

              status:
                refund.status ===
                'mismatch'
                  ? (
                      lang === 'zh-TW'
                        ? '金額／幣值不符'
                        : 'Mismatch'
                    )
                  : (
                      lang === 'zh-TW'
                        ? '確認收到'
                        : 'Received'
                    ),

              href:
                `#refund-detail/${
                  refund.id
                }`
            });
          }
        }
      );


  } catch (error) {

    console.error(
      'Failed to load Refund activities:',
      error
    );
  }


  // ==================================================
  // Newest activity first
  // ==================================================

  activities.sort(
    (a, b) =>
      b.timestampMs -
      a.timestampMs
  );


  return activities;
}


// ======================================================
// Recent Activity HTML
// ======================================================

function dashboardRecentActivityHtml(
  activities
) {

  if (!activities.length) {

    return `
      <p class="muted">
        ${
          lang === 'zh-TW'
            ? '目前沒有最近活動。'
            : 'There is no recent activity.'
        }
      </p>
    `;
  }


  return activities
    .slice(0, 5)
    .map(activity => `

      <div
        class="dashboard-activity-row"
        data-activity-href="${
          escapeHtml(
            activity.href
          )
        }"
        tabindex="0"
        role="button"
      >

        <div
          class="dashboard-activity-main"
        >

          <strong>
            ${escapeHtml(
              activity.title
            )}
          </strong>

          <span
            class="dashboard-activity-detail"
          >
            ${activity.detail}
          </span>

        </div>


        <div
          class="dashboard-activity-meta"
        >

          <span
            class="dashboard-activity-status"
          >
            ${escapeHtml(
              activity.status
            )}
          </span>

          <span class="muted">
            ${dashboardActivityDateTime(
              activity.timestamp
            )}
          </span>

        </div>

      </div>

    `)
    .join('');
}


// ======================================================
// Dashboard
// ======================================================

async function dashboard() {

  const isOwner =
    currentRole === 'owner';


  let myPendingConfirmations = [];
  let allPendingConfirmations = [];
  let unresolvedMismatches = [];

  let myPendingTransfers = [];
  let myPendingRefunds = [];
  let ownerRefundUpdates = [];

  let recentActivities = [];

  // ==================================================
// Receipt confirmation data
// ==================================================


// --------------------------------------------------
// 1. My pending confirmations
// --------------------------------------------------

try {

  const rawMyPendingConfirmations =
    await getMyPendingConfirmations({
      db,
      currentUser
    });

  console.log(
    'Dashboard my pending confirmations:',
    rawMyPendingConfirmations
  );


  myPendingConfirmations =
    rawMyPendingConfirmations
      .map(receipt =>
        attachPendingReminderInfo(
          receipt
        )
      )
      .sort((a, b) => {

        const dateA =
          String(
            a.purchaseDate || ''
          );

        const dateB =
          String(
            b.purchaseDate || ''
          );

        if (!dateA && !dateB) {
          return 0;
        }

        if (!dateA) {
          return 1;
        }

        if (!dateB) {
          return -1;
        }

        return dateA.localeCompare(
          dateB
        );
      });

} catch (error) {

  console.error(
    'FAILED: getMyPendingConfirmations',
    error
  );
}


// --------------------------------------------------
// 2. Owner: all pending receipts
// --------------------------------------------------

if (isOwner) {

  try {

    allPendingConfirmations =
      await getAllPendingReceipts({
        db
      });

    console.log(
      'Dashboard all pending receipts:',
      allPendingConfirmations
    );

  } catch (error) {

    console.error(
      'FAILED: getAllPendingReceipts',
      error
    );
  }


  // ------------------------------------------------
  // 3. Owner: unresolved mismatches
  // ------------------------------------------------

  try {

    unresolvedMismatches =
      await getUnresolvedMismatches({
        db
      });

    console.log(
      'Dashboard unresolved mismatches:',
      unresolvedMismatches
    );

  } catch (error) {

    console.error(
      'FAILED: getUnresolvedMismatches',
      error
    );
  }
}

// ==================================================
// Transfer data
// ==================================================

try {

  myPendingTransfers =
  await getMyPendingTransfers({
    db,
    currentUser
  });

console.log(
  'Dashboard pending transfers:',
  myPendingTransfers
);

} catch (error) {

  console.error(
    'Failed to load dashboard transfer data:',
    error
  );
}


  // ==================================================
// Refund data
// ==================================================

try {

  myPendingRefunds =
    await getMyPendingRefunds({
      db,
      currentUser
    });


  console.log(
    'Dashboard pending refunds:',
    myPendingRefunds
  );


} catch (error) {

  console.error(
    'Failed to load dashboard refund data:',
    error
  );
}


  // ==================================================
// Recent Activity
// ==================================================

try {

  recentActivities =
    await getDashboardRecentActivities();


  console.log(
    'Dashboard recent activities:',
    recentActivities
  );


} catch (error) {

  console.error(
    'Failed to load Dashboard recent activity:',
    error
  );
}

  
  // ==================================================
  // Shared "My Confirmation" panel
  // ==================================================

  const confirmationPanel = `
    <section class="panel">

      <h2>

        ${
          isOwner
            ? t('myConfirm', lang)
            : (
                lang === 'zh-TW'
                  ? '需要你確認'
                  : 'Need Your Confirmation'
              )
        }

        ${
          myPendingConfirmations.length > 0
            ? `
              <span class="badge">
                ${myPendingConfirmations.length}
              </span>
            `
            : ''
        }

      </h2>


      ${
        myPendingConfirmations.length === 0

          ? `
            <p class="muted">
              ${
                lang === 'zh-TW'
                  ? '目前沒有需要你確認的交易。'
                  : 'You have no transactions requiring confirmation.'
              }
            </p>
          `

          : myPendingConfirmations
              .slice(0, 3)
              .map(receipt =>
                dashboardConfirmationCardHtml(
                  receipt
                )
              )
              .join('')
      }


      ${
  myPendingConfirmations.length > 3
    ? `
        <div
          id="dashboardReceiptMore"
          hidden
        >
          ${
            myPendingConfirmations
              .slice(3)
              .map(receipt =>
                dashboardConfirmationCardHtml(
                  receipt
                )
              )
              .join('')
          }
        </div>

        <button
          type="button"
          class="dashboard-expand-button"
          data-expand-target="dashboardReceiptMore"
          data-more-count="${
            myPendingConfirmations.length - 3
          }"
        >
          ${
            lang === 'zh-TW'
              ? `顯示更多（+${
                  myPendingConfirmations.length - 3
                }）`
              : `Show More (+${
                  myPendingConfirmations.length - 3
                })`
          }
        </button>
      `
    : ''
}

    </section>
  `;


  // ==================================================
// Owner Pending Summary
// ==================================================

const pendingGroups =
  isOwner
    ? groupPendingByUser(
        allPendingConfirmations
      )
    : [];


const pendingSummaryHtml =

  pendingGroups.length === 0

    ? `
        <p class="muted">
          ${
            lang === 'zh-TW'
              ? '目前沒有等待確認的交易。'
              : 'There are no pending confirmations.'
          }
        </p>
      `

    : pendingGroups
        .slice(0, 3)
        .map(group => {

          const waitingValues =
            group.receipts
              .map(receipt =>
                receipt.daysWaiting
              )
              .filter(value =>
                Number.isFinite(value)
              );


          const oldestDays =
            waitingValues.length > 0
              ? Math.max(
                  ...waitingValues
                )
              : null;





return `
  <div class="dashboard-pending-user">

    <b>
      ${escapeHtml(
        group.userName
      )}
    </b>

    ·

    ${
      lang === 'zh-TW'
        ? `${group.receipts.length} 筆待確認`
        : `${group.receipts.length} pending`
    }

    ${
      oldestDays !== null
        ? (
            lang === 'zh-TW'
              ? ` · 最久 ${oldestDays} 天`
              : ` · oldest ${oldestDays} days`
          )
        : ''
    }

  </div>
`;
        })
        .join('');

  

// ==================================================
// Owner Mismatch Summary
// ==================================================

const mismatchPanel =
  isOwner
    ? `
        <section class="panel">

          <h2>

            ${
              lang === 'zh-TW'
                ? '需要處理'
                : 'Needs Attention'
            }

            ${
              unresolvedMismatches.length > 0
                ? `
                    <span class="badge">
                      ${unresolvedMismatches.length}
                    </span>
                  `
                : ''
            }

          </h2>


          ${
            unresolvedMismatches.length === 0

              ? `
                  <p class="muted">
                    ${
                      lang === 'zh-TW'
                        ? '目前沒有需要處理的不符項目。'
                        : 'There are no unresolved mismatches.'
                    }
                  </p>
                `

              : unresolvedMismatches
                  .slice(0, 3)
                  .map(item =>
                    mismatchDashboardCardHtml({
                      item,
                      lang
                    })
                  )
                  .join('')
          }


          ${
  unresolvedMismatches.length > 3
    ? `
        <div
          id="dashboardMismatchMore"
          hidden
        >
          ${
            unresolvedMismatches
              .slice(3)
              .map(item =>
                mismatchDashboardCardHtml({
                  item,
                  lang
                })
              )
              .join('')
          }
        </div>

        <button
          type="button"
          class="dashboard-expand-button"
          data-expand-target="dashboardMismatchMore"
          data-more-count="${
            unresolvedMismatches.length - 3
          }"
        >
          ${
            lang === 'zh-TW'
              ? `顯示更多（+${
                  unresolvedMismatches.length - 3
                }）`
              : `Show More (+${
                  unresolvedMismatches.length - 3
                })`
          }
        </button>
      `
    : ''
}

        </section>
      `
    : '';



  // ==================================================
// Transfer Confirmation Panel
// ==================================================

const transferConfirmationPanel = `

  <section class="panel">

    <h2>

      ${
        lang === 'zh-TW'
          ? '需要確認收款'
          : 'Transfers to Confirm'
      }

      ${
        myPendingTransfers.length > 0
          ? `
              <span class="badge">
                ${myPendingTransfers.length}
              </span>
            `
          : ''
      }

    </h2>


    ${
      myPendingTransfers.length === 0

        ? `
            <p class="muted">
              ${
                lang === 'zh-TW'
                  ? '目前沒有需要你確認的轉帳。'
                  : 'You have no transfers requiring confirmation.'
              }
            </p>
          `

        : myPendingTransfers
            .slice(0, 3)
            .map(transfer => `

              <div
                class="card dashboard-transfer-card"
                data-transfer-id="${escapeHtml(
                  transfer.id
                )}"
              >

                <div>

                  <strong>
                    ${escapeHtml(
                      transfer.senderName || '—'
                    )}
                    →
                    ${
                      lang === 'zh-TW'
                        ? '你'
                        : 'You'
                    }
                  </strong>

                </div>


                <div class="muted">

                  ${escapeHtml(
                    transfer.transferDate || '—'
                  )}

                </div>


                <div>

                  <strong>

                    ${Number(
                      transfer.amount || 0
                    ).toLocaleString(
                      'en-US',
                      {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2
                      }
                    )}

                    ${escapeHtml(
                      transfer.currency || ''
                    )}

                  </strong>

                </div>


                <div class="actions">

                  <button
                    type="button"
                    class="dashboard-transfer-review-btn"
                    data-transfer-id="${escapeHtml(
                      transfer.id
                    )}"
                  >
                    ${
                      lang === 'zh-TW'
                        ? '確認收款'
                        : 'Confirm Receipt'
                    }
                  </button>

                </div>

              </div>

            `)
            .join('')
    }

    ${
  myPendingTransfers.length > 3
    ? `
        <div
          id="dashboardTransferMore"
          hidden
        >
          ${
            myPendingTransfers
              .slice(3)
              .map(transfer => `

                <div
                  class="card dashboard-transfer-card"
                  data-transfer-id="${escapeHtml(
                    transfer.id
                  )}"
                >

                  <div>
                    <strong>
                      ${escapeHtml(
                        transfer.senderName || '—'
                      )}
                      →
                      ${
                        lang === 'zh-TW'
                          ? '你'
                          : 'You'
                      }
                    </strong>
                  </div>

                  <div class="muted">
                    ${escapeHtml(
                      transfer.transferDate || '—'
                    )}
                  </div>

                  <div>
                    <strong>
                      ${Number(
                        transfer.amount || 0
                      ).toLocaleString(
                        'en-US',
                        {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2
                        }
                      )}

                      ${escapeHtml(
                        transfer.currency || ''
                      )}
                    </strong>
                  </div>

                  <div class="actions">
                    <button
                      type="button"
                      class="dashboard-transfer-review-btn"
                      data-transfer-id="${escapeHtml(
                        transfer.id
                      )}"
                    >
                      ${
                        lang === 'zh-TW'
                          ? '確認收款'
                          : 'Confirm Receipt'
                      }
                    </button>
                  </div>

                </div>
              `)
              .join('')
          }
        </div>

        <button
          type="button"
          class="dashboard-expand-button"
          data-expand-target="dashboardTransferMore"
          data-more-count="${
            myPendingTransfers.length - 3
          }"
        >
          ${
            lang === 'zh-TW'
              ? `顯示更多（+${
                  myPendingTransfers.length - 3
                }）`
              : `Show More (+${
                  myPendingTransfers.length - 3
                })`
          }
        </button>
      `
    : ''
}

  </section>
`;



  // ==================================================
// Refund Confirmation Panel
// ==================================================

const refundConfirmationPanel = `

  <section class="panel">

    <h2>

      ${
        lang === 'zh-TW'
          ? '需要確認退款'
          : 'Refunds to Confirm'
      }

      ${
        myPendingRefunds.length > 0
          ? `
              <span class="badge">
                ${myPendingRefunds.length}
              </span>
            `
          : ''
      }

    </h2>


    ${
      myPendingRefunds.length === 0

        ? `
            <p class="muted">
              ${
                lang === 'zh-TW'
                  ? '目前沒有需要你確認的退款。'
                  : 'You have no Refunds requiring confirmation.'
              }
            </p>
          `

        : myPendingRefunds
            .slice(0, 3)
            .map(refund => `

              <div
                class="card refund-pending-card dashboard-refund-card"
                data-refund-id="${escapeHtml(
                  refund.id
                )}"
              >

                <div>

                  <strong>
                    ${escapeHtml(
                      refund.store || '—'
                    )}
                  </strong>

                  <span class="muted">
                    ${escapeHtml(
                      refund.refundDate || '—'
                    )}
                  </span>

                </div>


                <div>

                  <strong>
                    ${money(
                      refund.amount || 0,
                      refund.currency || ''
                    )}
                  </strong>

                </div>


                <div class="muted">

                  ${
                    lang === 'zh-TW'
                      ? '等待退款入帳'
                      : 'Waiting for Refund'
                  }

                  ·

                  ${escapeHtml(
                    refund.destinationLabel || '—'
                  )}

                </div>


                <div class="actions">

                  <button
                    type="button"
                    class="dashboard-refund-review-btn"
                    data-refund-id="${escapeHtml(
                      refund.id
                    )}"
                  >
                    ${
                      lang === 'zh-TW'
                        ? '確認退款'
                        : 'Confirm Refund'
                    }
                  </button>

                </div>

              </div>

            `)
            .join('')
    }

    ${
  myPendingRefunds.length > 3
    ? `
        <div
          id="dashboardRefundMore"
          hidden
        >
          ${
            myPendingRefunds
              .slice(3)
              .map(refund => `

                <div
                  class="
                    card
                    refund-pending-card
                    dashboard-refund-card
                  "
                  data-refund-id="${escapeHtml(
                    refund.id
                  )}"
                >

                  <div>
                    <strong>
                      ${escapeHtml(
                        refund.store || '—'
                      )}
                    </strong>

                    <span class="muted">
                      ${escapeHtml(
                        refund.refundDate || '—'
                      )}
                    </span>
                  </div>

                  <div>
                    <strong>
                      ${money(
                        refund.amount || 0,
                        refund.currency || ''
                      )}
                    </strong>
                  </div>

                  <div class="muted">
                    ${
                      lang === 'zh-TW'
                        ? '等待退款入帳'
                        : 'Waiting for Refund'
                    }

                    ·

                    ${escapeHtml(
                      refund.destinationLabel || '—'
                    )}
                  </div>

                  <div class="actions">
                    <button
                      type="button"
                      class="dashboard-refund-review-btn"
                      data-refund-id="${escapeHtml(
                        refund.id
                      )}"
                    >
                      ${
                        lang === 'zh-TW'
                          ? '確認退款'
                          : 'Confirm Refund'
                      }
                    </button>
                  </div>

                </div>
              `)
              .join('')
          }
        </div>

        <button
          type="button"
          class="dashboard-expand-button"
          data-expand-target="dashboardRefundMore"
          data-more-count="${
            myPendingRefunds.length - 3
          }"
        >
          ${
            lang === 'zh-TW'
              ? `顯示更多（+${
                  myPendingRefunds.length - 3
                }）`
              : `Show More (+${
                  myPendingRefunds.length - 3
                })`
          }
        </button>
      `
    : ''
}

  </section>
`;


  // ==================================================
// Recent Activity Panel
// ==================================================

const recentActivityPanel = `

  <section class="panel">

    <div
      class="dashboard-activity-heading"
    >

      <h2>
        ${
          lang === 'zh-TW'
            ? '最近活動'
            : 'Recent Activity'
        }
      </h2>

    </div>


    <div
      class="dashboard-activity-list"
    >

      ${dashboardRecentActivityHtml(
        recentActivities
      )}

    </div>


    ${
      recentActivities.length > 0
        ? `
            <a
              href="#history"
              class="dashboard-activity-more"
            >
              ${
                lang === 'zh-TW'
                  ? '顯示更多'
                  : 'Show More'
              }
            </a>
          `
        : ''
    }

  </section>
`;

  
  // ==================================================
  // Owner Dashboard
  // ==================================================

  if (isOwner) {

    page.innerHTML = `

      <div class="dashboard-quick-actions">

  <button
    type="button"
    class="
      dashboard-quick-action
      dashboard-quick-action-primary
    "
    onclick="location.hash='#new-receipt'"
  >
    <span class="dashboard-action-icon">
      🧾
    </span>

    <span>
      ${
        lang === 'zh-TW'
          ? '新增收據'
          : 'New Receipt'
      }
    </span>
  </button>


  <button
    type="button"
    class="dashboard-quick-action"
    onclick="location.hash='#my-confirmations'"
  >
    <span class="dashboard-action-icon">
      ✓
    </span>

    <span>
      ${
        lang === 'zh-TW'
          ? '需要確認'
          : 'Confirm'
      }
    </span>

    ${
      (
        myPendingConfirmations.length +
        myPendingTransfers.length +
        myPendingRefunds.length
      ) > 0
        ? `
            <span class="badge">
              ${
                myPendingConfirmations.length +
                myPendingTransfers.length +
                myPendingRefunds.length
              }
            </span>
          `
        : ''
    }
  </button>


  <button
    type="button"
    class="dashboard-quick-action"
    onclick="location.hash='#mismatches'"
  >
    <span class="dashboard-action-icon">
      ⚠
    </span>

    <span>
      ${
        lang === 'zh-TW'
          ? '需要處理'
          : 'Needs Attention'
      }
    </span>

    ${
      unresolvedMismatches.length > 0
        ? `
            <span class="badge">
              ${unresolvedMismatches.length}
            </span>
          `
        : ''
    }
  </button>


  <button
    type="button"
    class="
      dashboard-quick-action
      dashboard-quick-action-secondary
    "
    onclick="location.hash='#refund'"
  >
    <span class="dashboard-action-icon">
      💰
    </span>

    <span>
      ${
        lang === 'zh-TW'
          ? '建立退款'
          : 'New Refund'
      }
    </span>
  </button>


  <button
    type="button"
    class="
      dashboard-quick-action
      dashboard-quick-action-tertiary
    "
    onclick="location.hash='#transfer'"
  >
    <span class="dashboard-action-icon">
      ⇄
    </span>

    <span>
      ${
        lang === 'zh-TW'
          ? '建立轉帳'
          : 'New Transfer'
      }
    </span>
  </button>

</div>


      ${confirmationPanel}

      ${transferConfirmationPanel}

      ${refundConfirmationPanel}
      
      ${mismatchPanel}


      <section class="panel">

        <h2>
          ${t('waiting', lang)}
          ${
      allPendingConfirmations.length > 0
        ? `
            <span class="badge">
              ${allPendingConfirmations.length}
            </span>
          `
        : ''
    }
    
        </h2>

        ${pendingSummaryHtml}

        ${
          pendingGroups.length > 3
            ? `
                <a href="#pending">
                  ${
                    lang === 'zh-TW'
                      ? `顯示更多（+${
                          pendingGroups.length - 3
                        }）`
                      : `Show More (+${
                          pendingGroups.length - 3
                        })`
                  }
                </a>
              `
            : (
                pendingGroups.length > 0
                  ? `
                      <a href="#pending">
                        ${
                          lang === 'zh-TW'
                            ? '顯示更多'
                            : 'Show More'
                        }
                      </a>
                    `
                  : ''
              )
        }

</section>

${recentActivityPanel}
      
    `;

  }


  // ==================================================
  // Authorized User Dashboard
  // ==================================================

  else {

    page.innerHTML = `

      <div class="dashboard-quick-actions">

      <button
        type="button"
        class="
          dashboard-quick-action
          dashboard-quick-action-primary
        "
        onclick="location.hash='#my-confirmations'"
      >
        <span class="dashboard-action-icon">
          ✓
        </span>

        <span>
          ${
            lang === 'zh-TW'
              ? '需要確認'
              : 'Confirm'
          }
        </span>

        ${
          (
            myPendingConfirmations.length +
            myPendingTransfers.length +
            myPendingRefunds.length
          ) > 0
            ? `
                <span class="badge">
                  ${
                    myPendingConfirmations.length +
                    myPendingTransfers.length +
                    myPendingRefunds.length
                  }
                </span>
              `
            : ''
        }
      </button>


      <button
        type="button"
        class="dashboard-quick-action"
        onclick="location.hash='#transfer'"
      >
        <span class="dashboard-action-icon">
          ⇄
        </span>

        <span>
          ${
            lang === 'zh-TW'
              ? '建立轉帳'
              : 'New Transfer'
          }
        </span>
      </button>

    </div>


    ${confirmationPanel}

      ${transferConfirmationPanel}

      ${refundConfirmationPanel}
      
      ${recentActivityPanel}
    `;
  }


// ==================================================
// Dashboard Show More / Collapse
// ==================================================

page
  .querySelectorAll(
    '.dashboard-expand-button'
  )
  .forEach(button => {

    button.onclick = () => {

      const targetId =
        button.dataset.expandTarget;


      const target =
        page.querySelector(
          `#${targetId}`
        );


      if (!target) {
        return;
      }


      const willShow =
        target.hidden;


      target.hidden =
        !willShow;


      const moreCount =
        Number(
          button.dataset.moreCount || 0
        );


      button.textContent =
        willShow

          ? (
              lang === 'zh-TW'
                ? '收合'
                : 'Show Less'
            )

          : (
              lang === 'zh-TW'
                ? `顯示更多（+${moreCount}）`
                : `Show More (+${moreCount})`
            );
    };
  });


  
  // ==================================================
  // Bind Dashboard Confirmation Events
  // ==================================================

  bindDashboardConfirmationEvents(
    myPendingConfirmations
  );

// ==================================================
// Bind Transfer Review Buttons
// ==================================================

page
  .querySelectorAll(
    '.dashboard-transfer-review-btn'
  )
  .forEach(button => {

    button.onclick = () => {

      const transferId =
        button.dataset.transferId;


      if (!transferId) {
        return;
      }


      location.hash =
        `#transfer-detail/${transferId}`;
    };
  });



  // ==================================================
// Open Refund Confirmation
// ==================================================

page
  .querySelectorAll(
    '.dashboard-refund-review-btn'
  )
  .forEach(button => {

    button.onclick =
      () => {

        const refundId =
          button.dataset.refundId;


        if (!refundId) {
          return;
        }


        location.hash =
          `#refund-detail/${refundId}`;
      };
  });


// ==================================================
// Open Recent Activity Detail
// ==================================================

page
  .querySelectorAll(
    '.dashboard-activity-row'
  )
  .forEach(row => {

    const openActivity =
      () => {

        const href =
          row.dataset.activityHref;


        if (!href) {
          return;
        }


        location.hash =
          href.replace(
            /^#/,
            ''
          );
      };


    row.onclick =
      openActivity;


    row.onkeydown =
      event => {

        if (
          event.key === 'Enter' ||
          event.key === ' '
        ) {

          event.preventDefault();

          openActivity();
        }
      };
  });

  
  
  // Preload FX reference for Dashboard
  // confirmation cards.
  //
  // The FX area remains hidden until the
  // user selects TWD/local for a foreign-
  // currency Receipt.
  myPendingConfirmations
  .forEach(receipt => {

      const receiptId =
        String(
          receipt.id || ''
        );


      const card =
        Array.from(
          page.querySelectorAll(
            '.dashboard-confirmation-card'
          )
        )
          .find(element =>
            element.dataset.receiptId ===
            receiptId
          );


      if (!card) {
        return;
      }


      loadDashboardFxReference({
        receipt,
        container: card
      });
    });


  if (isOwner) {

    bindMismatchViewButtons(
      page
    );
  }
}

// ======================================================
// Dashboard Confirmation Card
// ======================================================

function dashboardConfirmationCardHtml(
  receipt
) {

  const depositAmount =
    Number(receipt.deposit?.amount || 0);

  const hasDeposit =
    Number.isFinite(depositAmount) &&
    depositAmount > 0;

  const reminderClass =
    getPendingReminderClass(
      receipt.daysWaiting
    );


  const reminderText =
    getPendingReminderText({
      daysWaiting:
        receipt.daysWaiting,

      lang
    });

  const receiptId =
    escapeHtml(
      receipt.id
    );


  const expectedCurrency =
    String(
      receipt.expectedSettlementCurrency ||
      receipt.currency ||
      ''
    )
      .trim()
      .toUpperCase();


  const currencies = [
    'USD',
    'TWD',
    'JPY',
    'EUR',
    'GBP',
    'CAD',
    'AUD',
    'KRW',
    'HKD',
    'SGD'
  ];


  if (
    expectedCurrency &&
    !currencies.includes(
      expectedCurrency
    )
  ) {
    currencies.unshift(
      expectedCurrency
    );
  }


  const currencyOptions =
    currencies
      .map(code => `
        <option
          value="${escapeHtml(code)}"
          ${
            code === expectedCurrency
              ? 'selected'
              : ''
          }
        >
          ${escapeHtml(code)}
        </option>
      `)
      .join('');


  return `

    <div
      class="
        card
        dashboard-confirmation-card
        ${reminderClass}
      "
      data-receipt-id="${receiptId}"
    >

      <div
        class="dashboard-confirmation-open"
        data-receipt-id="${receiptId}"
        style="cursor: pointer;"
      >

        <div class="dashboard-confirmation-summary">

  <span
    style="
      white-space: nowrap;
      flex: 0 0 auto;
    "
  >
    ${escapeHtml(
      receipt.purchaseDate || '—'
    )}
  </span>

  <span
    style="
      white-space: nowrap;
      flex: 0 1 auto;
    "
  >
    ${escapeHtml(
      receipt.store || '—'
    )}
  </span>

  <span
    style="
      white-space: nowrap;
      flex: 0 0 auto;
    "
  >
    ${money(
      receipt.total || 0,
      expectedCurrency
    )}
    ·
    ${escapeHtml(
  reminderText
)}
  </span>

</div>

      </div>


      ${
        hasDeposit
          ? `
            <div
              class="muted"
              style="
                margin:6px 0 10px;
                line-height:1.7;
              "
            >

              <div>

                ${
                  lang === 'zh-TW'
                    ? '實際消費金額'
                    : 'Actual Expense'
                }：

                ${money(
                  receipt.total || 0,
                  expectedCurrency
                )}

              </div>

              <div>

                ${
                  lang === 'zh-TW'
                    ? '押金'
                    : 'Deposit'
                }：

                ${money(
                  depositAmount,
                  receipt.currency || expectedCurrency
                )}

              </div>

              <div>

                ${
                  lang === 'zh-TW'
                    ? '含押金合計'
                    : 'Total Including Deposit'
                }：

                ${money(
                  Number(receipt.total || 0) +
                  depositAmount,
                  receipt.currency || expectedCurrency
                )}

              </div>

            </div>
          `
          : ''
      }


      <div class="field">

        <span class="field-label">

          ${
            lang === 'zh-TW'
              ? '信用卡通知顯示的請款幣值？'
              : 'Card notification currency type?'
          }

          <sup class="required-mark">*</sup>

        </span>


        <label class="confirmation-choice">

          <input
            type="radio"
            class="dashboard-currency-type"
            name="dashboard-currency-${receiptId}"
            value="local"
          >

          ${
            lang === 'zh-TW'
              ? '台幣'
              : 'TWD'
          }

        </label>


        <label class="confirmation-choice">

          <input
            type="radio"
            class="dashboard-currency-type"
            name="dashboard-currency-${receiptId}"
            value="foreign"
          >

          ${
            lang === 'zh-TW'
              ? '外幣'
              : 'Foreign'
          }

        </label>

      </div>


      <div class="field">

  <span class="field-label">

    ${
      lang === 'zh-TW'
        ? '信用卡通知金額是否相符？'
        : 'Does the card notification amount match?'
    }

    <sup class="required-mark">*</sup>

  </span>


  <label class="confirmation-choice">

    <input
      type="radio"
      class="dashboard-amount-match"
      name="dashboard-match-${receiptId}"
      value="match"
    >

    ${
      lang === 'zh-TW'
        ? '相符'
        : 'Match'
    }

  </label>


  <label class="confirmation-choice">

    <input
      type="radio"
      class="dashboard-amount-match"
      name="dashboard-match-${receiptId}"
      value="mismatch"
    >

    ${
      lang === 'zh-TW'
        ? '不符'
        : 'Does not match'
    }

  </label>

</div>


${
        hasDeposit
          ? `
            <div class="field">

              <p class="muted">

                ${
                  lang === 'zh-TW'
                    ? '金額是否相符，請以不含押金的實際消費金額為準。'
                    : 'Confirm the actual expense amount, excluding the deposit.'
                }

              </p>

              <span class="field-label">

                ${
                  lang === 'zh-TW'
                    ? '押金是否已退回？'
                    : 'Has the deposit been returned?'
                }

                (${money(
                  depositAmount,
                  receipt.currency || expectedCurrency
                )})

                <sup class="required-mark">*</sup>

              </span>


              <label class="confirmation-choice">

                <input
                  type="radio"
                  class="dashboard-deposit-return"
                  name="dashboard-deposit-${receiptId}"
                  value="returned"
                >

                ${
                  lang === 'zh-TW'
                    ? '已退回'
                    : 'Returned'
                }

              </label>


              <label class="confirmation-choice">

                <input
                  type="radio"
                  class="dashboard-deposit-return"
                  name="dashboard-deposit-${receiptId}"
                  value="not_returned"
                >

                ${
                  lang === 'zh-TW'
                    ? '未退回'
                    : 'Not Returned'
                }

              </label>

            </div>
          `
          : ''
      }
      
<div
  class="dashboard-reference-rate"
  hidden
>

</div>


<div class="actions dashboard-confirmation-actions">

  <button
    type="button"
    class="dashboard-submit-match-btn primary"
    data-receipt-id="${receiptId}"
    hidden
  >

    ${
      lang === 'zh-TW'
        ? '送出確認'
        : 'Submit Confirmation'
    }

  </button>


  <button
    type="button"
    class="dashboard-review-mismatch-btn"
    data-receipt-id="${receiptId}"
    hidden
  >

    ${
      lang === 'zh-TW'
        ? '進一步核對'
        : 'Review Details'
    }

  </button>

</div>

    </div>
  `;
}


// ======================================================
// Dashboard Confirmation Events
// ======================================================

function bindDashboardConfirmationEvents(
  receipts
) {

  page
    .querySelectorAll(
      '.dashboard-confirmation-card'
    )
    .forEach(card => {

      const receiptId =
        card.dataset.receiptId;


      const receipt =
        receipts.find(
          item =>
            item.id === receiptId
        );


      if (!receipt) {
        return;
      }


      // ------------------------------------------------
      // Click transaction summary
      // -> full confirmation page
      // ------------------------------------------------

      const openArea =
        card.querySelector(
          '.dashboard-confirmation-open'
        );


      if (openArea) {

        openArea.onclick =
          () => {

            location.hash =
              `#my-confirmations/${receipt.id}`;
          };
      }


      // ------------------------------------------------
      // Elements
      // ------------------------------------------------

      const currencyChoices =
        card.querySelectorAll(
          '.dashboard-currency-type'
        );


      const amountChoices =
        card.querySelectorAll(
          '.dashboard-amount-match'
        );


      const referenceRate =
        card.querySelector(
          '.dashboard-reference-rate'
        );


      const submitMatchButton =
        card.querySelector(
          '.dashboard-submit-match-btn'
        );


      const reviewMismatchButton =
        card.querySelector(
          '.dashboard-review-mismatch-btn'
        );


      // ------------------------------------------------
      // Currency choice
      //
      // Foreign-currency Receipt + TWD/local:
      // show FX reference.
      //
      // Foreign-currency Receipt + foreign:
      // hide FX reference.
      //
      // TWD Receipt:
      // never show FX reference.
      // ------------------------------------------------

      currencyChoices.forEach(
        radio => {

          radio.addEventListener(
            'change',
            () => {

              const receiptCurrency =
                String(
                  receipt.currency || ''
                )
                  .trim()
                  .toUpperCase();


              const shouldShowFx =
                receiptCurrency !== '' &&
                receiptCurrency !== 'TWD' &&
                radio.value === 'local';


              referenceRate.hidden =
                !shouldShowFx;
            }
          );
        }
      );


      // ------------------------------------------------
      // Amount match choice
      // ------------------------------------------------

      amountChoices.forEach(
        radio => {

          radio.addEventListener(
            'change',
            () => {

              const isMatch =
                radio.value === 'match';


              submitMatchButton.hidden =
                !isMatch;


              reviewMismatchButton.hidden =
                isMatch;
            }
          );
        }
      );


      // ------------------------------------------------
      // Quick normal confirmation
      // ------------------------------------------------

      submitMatchButton.onclick =
        async () => {

          const currencyChoice =
            card.querySelector(
              '.dashboard-currency-type:checked'
            );


          const amountChoice =
            card.querySelector(
              '.dashboard-amount-match:checked'
            );


          if (!currencyChoice) {

            alert(
              lang === 'zh-TW'
                ? '請先選擇信用卡通知顯示的是台幣或外幣。'
                : 'Please select TWD or foreign currency first.'
            );

            return;
          }


          if (
            !amountChoice ||
            amountChoice.value !== 'match'
          ) {

            alert(
              lang === 'zh-TW'
                ? '請確認信用卡通知金額是否相符。'
                : 'Please confirm whether the amount matches.'
            );

            return;
          }


          const hasDeposit =
            Number(receipt.deposit?.amount || 0) > 0;

          const depositChoice =
            card.querySelector(
              '.dashboard-deposit-return:checked'
            );

          if (
            hasDeposit &&
            !depositChoice
          ) {

            alert(
              lang === 'zh-TW'
                ? '請確認押金是否已退回。'
                : 'Please confirm whether the deposit has been returned.'
            );

            return;

          }

          const depositReturnStatus =
            hasDeposit
              ? depositChoice.value
              : null;
          
          submitMatchButton.disabled =
            true;


          submitMatchButton.textContent =
            lang === 'zh-TW'
              ? '正在送出…'
              : 'Submitting…';


          try {

            await saveMyConfirmation({
              db,
              currentUser,
              receipt,

              notificationCurrencyType:
                currencyChoice.value,

              amountMatchStatus:
                'match',

              depositReturnStatus

            });


            await dashboard();


          } catch (error) {

            console.error(
              'Dashboard quick confirmation failed:',
              error
            );


            alert(
              `${
                lang === 'zh-TW'
                  ? '送出確認失敗'
                  : 'Failed to submit confirmation'
              }: ${error.message}`
            );


            submitMatchButton.disabled =
              false;


            submitMatchButton.textContent =
              lang === 'zh-TW'
                ? '送出確認'
                : 'Submit Confirmation';
          }
        };


      // ------------------------------------------------
      // Amount mismatch
      // -> continue in full confirmation page
      //
      // Save currency choice temporarily so the
      // full page can restore it.
      // ------------------------------------------------

      reviewMismatchButton.onclick =
        () => {

          const currencyChoice =
            card.querySelector(
              '.dashboard-currency-type:checked'
            );


          if (!currencyChoice) {

            alert(
              lang === 'zh-TW'
                ? '請先選擇信用卡通知顯示的是台幣或外幣。'
                : 'Please select TWD or foreign currency first.'
            );

            return;
          }


          const depositChoice =
            card.querySelector(
              '.dashboard-deposit-return:checked'
            );


          sessionStorage.setItem(
            `confirmation-draft-${receipt.id}`,
            JSON.stringify({

              notificationCurrencyType:
                currencyChoice.value,

              amountMatchStatus:
                'mismatch',

              depositReturnStatus:
                depositChoice?.value || null

            })
          );


          location.hash =
            `#my-confirmations/${receipt.id}`;
        };

    });
}



// ======================================================
// HTML escaping
// ======================================================

function escapeHtml(value) {

  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}


// ======================================================
// Placeholder
// ======================================================

function placeholder(title) {
  page.innerHTML = `
    <section class="panel">
      <h1>${title}</h1>

      <p class="muted">
        This module is wired into the V1 project structure
        and will use Firestore data after Firebase setup.
      </p>
    </section>
  `;
}


// ======================================================
// Name Normalization Helpers
// ======================================================

// Used for matching/searching.
//
// Examples:
// " Target "       -> "target"
// "GIANT   EAGLE"  -> "giant eagle"
// "Macy's"         -> "macy's"
//
// IMPORTANT:
// We do NOT remove apostrophes or other punctuation.
// "Macy's" and "Macys" remain different until Owner merges them.

function normalizeNameKey(value) {

  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase();
}


// ------------------------------------------------------
// Default display name
//
// target       -> Target
// giant eagle  -> Giant Eagle
// macy's       -> Macy's
//
// This is only the DEFAULT display.
// Later Owner can manually change the canonical display name.
// ------------------------------------------------------

function formatDisplayName(value) {

  const cleaned =
    String(value || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLocaleLowerCase();


  return cleaned.replace(
    /(^|[\s-])([a-z])/g,
    (match, separator, letter) =>
      separator + letter.toUpperCase()
  );
}


// ======================================================
// Routing
// ======================================================

function route() {
  // Never render application pages without authorization.
  if (!currentUser || !currentRole) {
    return;
  }

  const r = location.hash.slice(1) || 'dashboard';

if (r === 'dashboard') {

  dashboard();


} else if (r === 'pending') {

  pendingPage({
    db,
    currentRole,
    lang,
    page
  });


} else if (r === 'receipt-drafts') {

  receiptDraftsPage({
    db,
    currentUser,
    currentRole,
    lang,
    page
  });


} else if (
  r.startsWith('receipt-draft/')
) {

  const draftId =
    r.substring(
      'receipt-draft/'.length
    );


  if (!draftId) {

    location.hash =
      '#receipt-drafts';

    return;
  }


  receiptPage({
    db,
    currentUser,
    currentRole,
    lang,
    page,
    escapeHtml,
    normalizeNameKey,
    formatDisplayName,

    draftId
  });


} else if (r === 'new-receipt') {

  receiptPage({
    db,
    currentUser,
    currentRole,
    lang,
    page,
    escapeHtml,
    normalizeNameKey,
    formatDisplayName
  });


} else if (
  r === 'my-confirmations' ||
  r.startsWith('my-confirmations/')
) {
  
  const receiptId =
    r.startsWith('my-confirmations/')
      ? r.substring(
          'my-confirmations/'.length
        )
      : null;

  myConfirmationPage({
    db,
    currentUser,
    lang,
    page,
    receiptId
  });

} else if (
  r.startsWith(
    'unmatched-detail/'
  )
) {

  const reportId =
    r.substring(
      'unmatched-detail/'.length
    );


  unmatchedTransactionDetailPage({
    db,
    currentUser,
    currentRole,
    lang,
    page,
    reportId
  });


} else if (r === 'mismatches') {

  mismatchPage({
    db,
    currentRole,
    lang,
    page
  });


} else if (
  r.startsWith('mismatches/')
) {

  const parts =
    r.split('/');


  const receiptId =
    parts[1] || null;


  const confirmationUserId =
    parts[2] || null;


  mismatchDetailPage({
    db,
    currentUser,
    currentRole,
    lang,
    page,
    receiptId,
    confirmationUserId
  });


} else if (r.startsWith('receipt-detail/')) {

  const receiptId =
    r.substring(
      'receipt-detail/'.length
    );

  receiptDetailPage({
    db,
    currentUser,
    currentRole,
    lang,
    page,
    receiptId
  });

  
} else if (r === 'related') {

  authorizedUserRelatedPage({
    db,
    currentUser,
    currentRole,
    lang,
    page
  });


} else if (r === 'unmatched') {

  authorizedUserUnmatchedPage({
    db,
    currentUser,
    currentRole,
    currentProfile,
    lang,
    page
  });


} else if (r === 'history') {

  historyPage({
    db,
    currentUser,
    currentRole,
    lang,
    page
  });

} else if (r === 'promotions') {

  promotionsPage({
    db,
    currentUser,
    currentRole,
    lang,
    page
  });


} else if (r === 'refund') {

  refundPage({
    db,
    currentUser,
    currentRole,
    lang,
    page
  });


} else if (
  r.startsWith('refund-detail/')
) {

  const refundId =
    r.substring(
      'refund-detail/'.length
    );


  refundDetailPage({
    db,
    currentUser,
    currentRole,
    lang,
    page,
    refundId
  });
} else if (r === 'transfer') {

  transferPage({
    db,
    currentUser,
    currentRole,
    currentProfile,
    lang,
    page,
    escapeHtml
  });


} else if (
  r.startsWith('transfer-detail/')
) {

  const transferId =
    r.substring(
      'transfer-detail/'.length
    );


  transferDetailPage({
    db,
    currentUser,
    currentRole,
    lang,
    page,
    transferId,
    escapeHtml
  });

} else if (r === 'cards') {

  cardsPage({
    db,
    currentUser,
    currentRole,
    lang,
    page,
    escapeHtml
  });

} else if (r === 'management') {

  managementPage({
    db,
    currentUser,
    currentRole,
    lang,
    page
  });


} else if (
  r.startsWith(
    'product-detail/'
  )
) {

  const productId =
    r.substring(
      'product-detail/'.length
    );


  productDetailPage({
    db,
    currentUser,
    currentRole,
    lang,
    page,
    productId
  });


} else {

  placeholder(
    r.replaceAll('-', ' ')
  );
}

  drawer.hidden = true;
}


// ======================================================
// Google Login
// ======================================================

googleLoginButton.onclick = async () => {
  authMessage.textContent =
    lang === 'zh-TW'
      ? '正在登入…'
      : 'Signing in…';

  try {
    await signInWithPopup(auth, googleProvider);
  } catch (error) {
    console.error('Google sign-in error:', error);

    authMessage.textContent =
      `${
        lang === 'zh-TW'
          ? '登入失敗'
          : 'Sign-in failed'
      }: ${error.message}`;
  }
};


// ======================================================
// Authentication + Firestore authorization
// ======================================================

onAuthStateChanged(auth, async (user) => {

  // --------------------------------------------------
  // Signed out
  // --------------------------------------------------

  if (!user) {
    currentUser = null;
    currentRole = null;
    currentProfile = null;

    drawer.innerHTML = '';

    app.hidden = true;
    login.hidden = false;

    resetLoginView();

    return;
  }


  // --------------------------------------------------
  // Firebase Authentication succeeded
  // --------------------------------------------------

  currentUser = user;

  console.log('Firebase user:', user);
  console.log('UID:', user.uid);

  authMessage.textContent =
    lang === 'zh-TW'
      ? '正在驗證使用權限…'
      : 'Checking access…';


  // Keep the application hidden until authorization
  // has been verified.
  app.hidden = true;


  try {

    // users/{Firebase UID}
    const profileRef = doc(
      db,
      'users',
      user.uid
    );

    const profileSnap = await getDoc(profileRef);


    // ------------------------------------------------
    // No Firestore authorization profile
    // ------------------------------------------------

    if (!profileSnap.exists()) {
      console.warn(
        'No authorized user profile for UID:',
        user.uid
      );

      currentRole = null;
      currentProfile = null;

      showAccessDenied();

      return;
    }


    const profile = profileSnap.data();


    // ------------------------------------------------
    // Account disabled
    // ------------------------------------------------

    if (profile.active !== true) {
      console.warn(
        'User account is inactive:',
        user.uid
      );

      currentRole = null;
      currentProfile = null;

      showAccessDenied();

      return;
    }


    // ------------------------------------------------
    // Validate role
    // ------------------------------------------------

    if (
      profile.role !== 'owner' &&
      profile.role !== 'authorizedUser'
    ) {
      console.warn(
        'Invalid user role:',
        profile.role
      );

      currentRole = null;
      currentProfile = null;

      showAccessDenied();

      return;
    }


    // ------------------------------------------------
    // Authorized
    // ------------------------------------------------

    currentProfile = profile;
    currentRole = profile.role;

    console.log(
      'Authorized role:',
      currentRole
    );

    authMessage.textContent = '';

    login.hidden = true;
    app.hidden = false;

    renderMenu();
    route();

  } catch (error) {

    console.error(
      'Authorization check failed:',
      error
    );

    currentRole = null;
    currentProfile = null;

    login.hidden = false;
    app.hidden = true;

    login.querySelector('h1').textContent =
      lang === 'zh-TW'
        ? '權限驗證失敗'
        : 'Authorization Error';

    login.querySelector('p').textContent =
      lang === 'zh-TW'
        ? '目前無法驗證此帳號的使用權限。'
        : 'Unable to verify access for this account.';

    googleLoginButton.hidden = true;

    authMessage.innerHTML = `
      <button id="authErrorSignOut" class="primary">
        ${
          lang === 'zh-TW'
            ? '登出並重試'
            : 'Sign out and try again'
        }
      </button>
    `;

    document.querySelector(
      '#authErrorSignOut'
    ).onclick = async () => {
      await signOut(auth);
    };
  }
});


// ======================================================
// Hamburger Menu
// ======================================================

document.querySelector('#menuBtn').onclick = () => {
  drawer.hidden = !drawer.hidden;
};


// ======================================================
// Language
// ======================================================

document.querySelector('#langBtn').onclick = () => {

  lang =
    lang === 'zh-TW'
      ? 'en'
      : 'zh-TW';

  localStorage.setItem(
    'ff-lang',
    lang
  );

  document.querySelector('#langBtn').textContent =
    lang === 'zh-TW'
      ? 'EN'
      : '中文';

  renderMenu();
  route();
};


// ======================================================
// Hash routing
// ======================================================

addEventListener(
  'hashchange',
  route
);
