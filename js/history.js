import {
  collection,
  getDocs,
  query,
  where
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';

import * as XLSX from 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs';

import { jsPDF } from 'https://cdn.jsdelivr.net/npm/jspdf@3.0.3/+esm';

import {
  getFxReference,
  buildFxDisplay
} from './fx.js';

import {
  getMyTransferHistory
} from './transfer.js';

import {
  getAllRefunds
} from './refund.js';

// import 'https://cdn.jsdelivr.net/npm/jspdf-autotable@5.0.2/+esm';

// ======================================================
// Helpers
// ======================================================

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}


function formatMoney(
  amount,
  currency
) {
  const number =
    Number(amount || 0);

  const code =
    String(currency || '')
      .trim()
      .toUpperCase();

  return `${code || '—'} ${number.toFixed(2)}`;
}


function getExportCategory(transaction) {

  const source =
    transaction.source || {};

  const categories =
    Array.isArray(source.categories)
      ? source.categories
          .map(category =>
            String(category ?? '').trim()
          )
          .filter(Boolean)
      : [];

  if (categories.length > 0) {

    return [...new Set(categories)].join(', ');

  }

  return String(
    source.category || ''
  ).trim();

}


function getExportDepositAmount(transaction) {

  if (transaction.type !== 'receipt') {
    return null;
  }

  const amount =
    Number(
      transaction.source?.deposit?.amount || 0
    );

  return (
    Number.isFinite(amount) &&
    amount > 0
  )
    ? amount
    : null;

}


function getExportTotalWithDeposit(transaction) {

  const amount =
    Number(transaction.amount || 0);

  const deposit =
    getExportDepositAmount(transaction);

  return Math.round(
    (amount + (deposit ?? 0)) * 100
  ) / 100;

}



function getTodayString() {
  const now = new Date();

  const year =
    now.getFullYear();

  const month =
    String(
      now.getMonth() + 1
    ).padStart(2, '0');

  const day =
    String(
      now.getDate()
    ).padStart(2, '0');

  return `${year}-${month}-${day}`;
}


function getMonthsAgoString(
  months
) {
  const today = new Date();

  const target =
    new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate()
    );


  const originalDay =
    target.getDate();


  target.setDate(1);

  target.setMonth(
    target.getMonth() - months
  );


  const lastDayOfTargetMonth =
    new Date(
      target.getFullYear(),
      target.getMonth() + 1,
      0
    ).getDate();


  target.setDate(
    Math.min(
      originalDay,
      lastDayOfTargetMonth
    )
  );


  const year =
    target.getFullYear();

  const month =
    String(
      target.getMonth() + 1
    ).padStart(2, '0');

  const day =
    String(
      target.getDate()
    ).padStart(2, '0');


  return `${year}-${month}-${day}`;
}


// ======================================================
// Normalize transactions
// ======================================================

function receiptToTransaction(
  receipt
) {
  return {
    id: receipt.id,

    type: 'receipt',

    transactionDate:
      String(
        receipt.purchaseDate || ''
      ),

    store:
      receipt.store || '—',

    amount:
      Number(
        receipt.total || 0
      ),

    currency:
      String(
        receipt.currency || ''
      )
        .trim()
        .toUpperCase(),

    paymentMethod:
      receipt.paymentMethod || '',

    fxDisplay:
      null,

    source:
      receipt
  };
}


function refundToTransaction(
  refund
) {

  return {

    id:
      refund.id,

    type:
      'refund',

    transactionDate:
      String(
        refund.refundDate || ''
      ),

    store:
      refund.store || '—',

    amount:
      Number(
        refund.amount || 0
      ),

    currency:
      String(
        refund.currency || ''
      )
        .trim()
        .toUpperCase(),

    paymentMethod:
      refund.destinationLabel || '',

    fxDisplay:
      null,

    source:
      refund
  };
}


async function attachFxToTransaction(
  transaction
) {

  if (
    !transaction ||
    transaction.type !== 'receipt'
  ) {
    return transaction;
  }


  const receipt =
    transaction.source;


  if (
    !receipt ||
    receipt.paymentMethod !== 'card'
  ) {
    return transaction;
  }


  const currency =
    String(
      receipt.currency || ''
    )
      .trim()
      .toUpperCase();


  if (
    !currency ||
    currency === 'TWD'
  ) {
    return transaction;
  }


  const network =
    receipt.cardSnapshot?.network ||
    '';


  if (!network) {
    return transaction;
  }


  try {

    const fxReference =
      await getFxReference({
        purchaseDate:
          receipt.purchaseDate,

        currency,

        network
      });


    if (!fxReference.available) {
      return transaction;
    }


    const fxDisplay =
      buildFxDisplay(
        fxReference,
        receipt.total
      );


    return {
      ...transaction,
      fxDisplay
    };


  } catch (error) {

    console.error(
      `Failed to load FX for receipt ${receipt.id}:`,
      error
    );

    return transaction;
  }
}



// ======================================================
// Date filtering
// ======================================================

function filterByPeriod(
  transactions,
  period,
  customStart,
  customEnd
) {

  if (period === 'all') {
    return transactions;
  }


  let startDate = '';
  let endDate = '';


  if (period === '1m') {

    startDate =
      customStart ||
      getMonthsAgoString(1);

    endDate =
      customEnd ||
      getTodayString();

  }


  if (period === '3m') {

    startDate =
      customStart ||
      getMonthsAgoString(3);

    endDate =
      customEnd ||
      getTodayString();

  }


  if (period === '6m') {

    startDate =
      customStart ||
      getMonthsAgoString(6);

    endDate =
      customEnd ||
      getTodayString();

  }


  if (period === '12m') {

    startDate =
      customStart ||
      getMonthsAgoString(12);

    endDate =
      customEnd ||
      getTodayString();

  }


  if (period === 'custom') {

    startDate =
      customStart || '';

    endDate =
      customEnd || '';

  }


  return transactions.filter(
    transaction => {

      const date =
        transaction.transactionDate;


      if (!date) {
        return false;
      }


      if (
        startDate &&
        date < startDate
      ) {
        return false;
      }


      if (
        endDate &&
        date > endDate
      ) {
        return false;
      }


      return true;
    }
  );
}



// ======================================================
// Type filtering
// ======================================================

function filterByType(
  transactions,
  type
) {
  if (type === 'all') {
    return transactions;
  }


  return transactions.filter(
    transaction =>
      transaction.type === type
  );
}


// ======================================================
// Transaction card
// ======================================================

function transactionCardHtml({
  transaction,
  lang
}) {
  const isRefund =
    transaction.type === 'refund';

  const depositAmount =
    Number(
      transaction.source?.deposit?.amount || 0
    );

  const hasDeposit =
    transaction.type === 'receipt' &&
    Number.isFinite(depositAmount) &&
    depositAmount > 0;


  const typeText =
    isRefund
      ? (
          lang === 'zh-TW'
            ? '退款'
            : 'Refund'
        )
      : (
          lang === 'zh-TW'
            ? '消費'
            : 'Purchase'
        );


  const amountText =
  isRefund
    ? `+${formatMoney(
        transaction.amount,
        transaction.currency
      )}`
    : formatMoney(
        transaction.amount,
        transaction.currency
      );



  return `

    <div
      class="history-transaction-card"
      data-transaction-id="${escapeHtml(
        transaction.id
      )}"
      data-transaction-type="${escapeHtml(
        transaction.type
      )}"
    >

      <div class="history-transaction-main">

        <div>

          <strong>
            ${escapeHtml(
              transaction.store
            )}
          </strong>

          <span class="muted">
            ${escapeHtml(
              transaction.transactionDate || '—'
            )}
          </span>

          <span class="muted">
            ${escapeHtml(typeText)}
          </span>

        </div>


        <strong>
          ${escapeHtml(amountText)}

          ${
            hasDeposit
              ? `
                  <span
                    class="muted"
                    style="
                      display: block;
                      margin-top: 4px;
                      font-size: 0.82rem;
                      font-weight: normal;
                    "
                  >
                    ${
                      lang === 'zh-TW'
                        ? '押金'
                        : 'Deposit'
                    }：

                    ${escapeHtml(
                      formatMoney(
                        depositAmount,
                        transaction.currency
                      )
                    )}
                  </span>
                `
              : ''
          }

        </strong>

        ${
            transaction.fxDisplay
              ? `
                  <div
                    class="muted"
                    style="
                      margin-top: 4px;
                      font-size: 0.82rem;
                      line-height: 1.35;
                    "
                  >

                    <div>
                      ${escapeHtml(
                        transaction.source
                          ?.cardSnapshot
                          ?.network ||
                        transaction.fxDisplay.source ||
                        'FX'
                      )}
                      ·
                      ${
                        lang === 'zh-TW'
                          ? '參考日期'
                          : 'Reference'
                      }:
                      ${escapeHtml(
                        transaction.fxDisplay
                          .formattedReferenceDate
                      )}
                    </div>

                    <div>
                      1
                      ${escapeHtml(
                        transaction.fxDisplay.currency
                      )}
                      ≈
                      ${escapeHtml(
                        transaction.fxDisplay.formattedRate
                      )}
                      ${escapeHtml(
                        transaction.fxDisplay.homeCurrency
                      )}
                      （${escapeHtml(
                        transaction.fxDisplay.sourceLabel
                      )}）
                    </div>

                    <div>
                      ${escapeHtml(
                        transaction.fxDisplay.currency
                      )}
                      ${Number(
                        transaction.fxDisplay.foreignAmount
                      ).toLocaleString(
                        'en-US',
                        {
                          maximumFractionDigits: 2
                        }
                      )}
                      ≈
                      ${escapeHtml(
                        transaction.fxDisplay.homeCurrency
                      )}
                      ${escapeHtml(
                        transaction.fxDisplay
                          .formattedConvertedAmount
                      )}
                    </div>

                  </div>
                `
              : ''
          }

        </div>

      </div>

    </div>
  `;
}



// ======================================================
// Excel Export
// ======================================================

function exportTransactionsToExcel({
  transactions,
  period,
  type,
  customStart,
  customEnd,
  lang
}) {

  if (
    !transactions ||
    transactions.length === 0
  ) {
    alert(
      lang === 'zh-TW'
        ? '目前沒有可匯出的交易。'
        : 'There are no transactions to export.'
    );

    return;
  }


  // ==================================================
  // Transaction rows
  // ==================================================

  const rows =
    transactions.map(
      transaction => {

        const source =
          transaction.source || {};


        const transactionType =
          transaction.type === 'refund'
            ? (
                lang === 'zh-TW'
                  ? '退款'
                  : 'Refund'
              )
            : (
                lang === 'zh-TW'
                  ? '消費'
                  : 'Purchase'
              );


        const paymentMethod =
          source.paymentMethod ||
          transaction.paymentMethod ||
          '';


        return {

          '交易日期':
            transaction.transactionDate || '',

          '交易類型':
            transactionType,

          '商店':
            transaction.store || '',

          'Branch':
            source.branch || '',


          '幣別':
            transaction.currency || '',

          '最終金額':
            Number(
              transaction.amount || 0
            ),

          '押金':
            getExportDepositAmount(transaction) ?? '',

          '含押金合計':
            getExportTotalWithDeposit(transaction),

          '付款方式':
            paymentMethod,

          '分類':
            getExportCategory(transaction),

          '原商品小計':
            Number(
              source.originalItemsSubtotal || 0
            ),

          '商品折扣':
            Number(
              source.itemDiscountTotal || 0
            ),

          'Receipt 折扣':
            Number(
              source.receiptDiscount || 0
            ),

          '稅額':
            Number(
              source.tax || 0
            ),

          '其他費用':
            Number(
              source.fees || 0
            ),

          '備註':
            source.notes || ''

        };
      }
    );


  // ==================================================
  // Workbook
  // ==================================================

  const workbook =
    XLSX.utils.book_new();


  const worksheet =
    XLSX.utils.json_to_sheet(
      rows
    );


  
  // Format numeric amount columns.

  for (let row = 2; row <= rows.length + 1; row++) {

    ['F', 'G', 'H'].forEach(column => {

      const cell =
        worksheet[`${column}${row}`];

      if (cell && cell.t === 'n') {

        cell.z = '#,##0.00';

      }

    });

  }



  // ==================================================
  // Column widths
  // ==================================================

  worksheet['!cols'] = [

    { wch: 14 }, // 日期
    { wch: 12 }, // 類型
    { wch: 24 }, // 商店
    { wch: 22 }, // Branch
    { wch: 10 }, // 幣別
    { wch: 14 }, // 最終金額
    { wch: 14 }, // 押金
    { wch: 18 }, // 含押金合計
    { wch: 14 }, // 付款方式
    { wch: 18 }, // 分類
    { wch: 16 }, // 原商品小計
    { wch: 14 }, // 商品折扣
    { wch: 16 }, // Receipt 折扣
    { wch: 12 }, // 稅額
    { wch: 12 }, // 其他費用
    { wch: 30 }  // 備註

  ];


  XLSX.utils.book_append_sheet(
    workbook,
    worksheet,
    '交易歷史'
  );


  // ==================================================
  // Filter information sheet
  // ==================================================

  let periodText = '所有交易';

  if (period === '1m') {
    periodText = '最近 1 個月';
  }


  if (period === '3m') {
    periodText = '最近 3 個月';
  }


  if (period === '6m') {
    periodText = '最近 6 個月';
  }


  if (period === '12m') {
    periodText = '最近 12 個月';
  }


  if (period === 'custom') {

    periodText =
      `${customStart || '不限'} ～ ${
        customEnd || '不限'
      }`;

  }


  let typeText = '全部';


  if (type === 'receipt') {
    typeText = '消費';
  }


  if (type === 'refund') {
    typeText = '退款';
  }


  const infoRows = [

    {
      '項目': '期間',
      '內容': periodText
    },

    {
      '項目': '交易類型',
      '內容': typeText
    },

    {
      '項目': '匯出筆數',
      '內容': transactions.length
    },

    {
      '項目': '匯出日期',
      '內容': getTodayString()
    }

  ];


  const infoSheet =
    XLSX.utils.json_to_sheet(
      infoRows
    );


  infoSheet['!cols'] = [
    { wch: 16 },
    { wch: 30 }
  ];


  XLSX.utils.book_append_sheet(
    workbook,
    infoSheet,
    '匯出資訊'
  );


  // ==================================================
  // Filename
  // ==================================================

  let filenamePeriod =
    period;


  if (period === 'all') {
    filenamePeriod =
      'all';
  }


  if (period === 'custom') {

    filenamePeriod =
      `${customStart || 'start'}_${customEnd || 'end'}`;

  }


  const filename =
    `transaction-history_${filenamePeriod}_${getTodayString()}.xlsx`;


  XLSX.writeFile(
    workbook,
    filename
  );
}



let chinesePdfFontPromise = null;

async function loadChinesePdfFont() {
  if (!chinesePdfFontPromise) {
    chinesePdfFontPromise = (async () => {
      const fontUrl = new URL(
        '../fonts/NotoSansTC-VariableFont_wght.ttf',
        import.meta.url
      );

      const response = await fetch(fontUrl);

      if (!response.ok) {
        throw new Error(
          `Unable to load PDF font: ${response.status}`
        );
      }

      const buffer = await response.arrayBuffer();
      const bytes = new Uint8Array(buffer);

      // Convert font bytes to Base64 for jsPDF.
      let binary = '';
      const chunkSize = 8192;

      for (let i = 0; i < bytes.length; i += chunkSize) {
        const chunk = bytes.subarray(i, i + chunkSize);

        for (let j = 0; j < chunk.length; j++) {
          binary += String.fromCharCode(chunk[j]);
        }
      }

      return btoa(binary);
    })().catch(error => {
      chinesePdfFontPromise = null;
      throw error;
    });
  }

  return chinesePdfFontPromise;
}



// ======================================================
// PDF Export
// ======================================================

async function exportTransactionsToPdf({
  transactions,
  period,
  type,
  customStart,
  customEnd,
  lang
}) {

  if (
    !transactions ||
    transactions.length === 0
  ) {

    alert(
      lang === 'zh-TW'
        ? '目前沒有可匯出的交易。'
        : 'There are no transactions to export.'
    );

    return;
  }


  // ==================================================
  // Period
  // ==================================================

  let periodText =
    'All Transactions';


  if (period === '1m') {
    periodText = 'Last 1 Month';
  }


  if (period === '3m') {
    periodText = 'Last 3 Months';
  }


  if (period === '6m') {
    periodText = 'Last 6 Months';
  }


  if (period === '12m') {
    periodText = 'Last 12 Months';
  }


  if (period === 'custom') {

    periodText =
      `${customStart || 'No Start'} - ${
        customEnd || 'No End'
      }`;

  }


  // ==================================================
  // Type
  // ==================================================

  let typeText = 'All';


  if (type === 'receipt') {
    typeText = 'Purchase';
  }


  if (type === 'refund') {
    typeText = 'Refund';
  }


  // ==================================================
  // PDF
  // ==================================================

  const fontBase64 = await loadChinesePdfFont();

const pdf =
  new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4'
  });

// Register the Traditional Chinese font.
pdf.addFileToVFS(
  'NotoSansTC-VariableFont_wght.ttf',
  fontBase64
);

pdf.addFont(
  'NotoSansTC-VariableFont_wght.ttf',
  'NotoSansTC',
  'normal'
);

// Use the same font for bold text as a fallback.
pdf.addFont(
  'NotoSansTC-VariableFont_wght.ttf',
  'NotoSansTC',
  'bold'
);

pdf.setFont(
  'NotoSansTC',
  'normal'
);


  const pageWidth =
    pdf.internal.pageSize.getWidth();


  const pageHeight =
    pdf.internal.pageSize.getHeight();


  const leftMargin = 14;

  const rightMargin = 14;

  const bottomMargin = 14;


  // ==================================================
  // Column positions
  // ==================================================

  const columns = {

    date: 14,

    type: 39,

    store: 60,

    currency: 118,

    amount: 157,

    deposit: 183,

    totalWithDeposit: 211,

    category: 217,

    payment: 260

  };


  // ==================================================
  // Helpers
  // ==================================================

  function drawPageHeader(
    includeReportHeader = false
  ) {

    if (includeReportHeader) {

      pdf.setFontSize(18);

      pdf.text(
        'Transaction History',
        leftMargin,
        16
      );


      pdf.setFontSize(9);

      pdf.text(
        `Period: ${periodText}`,
        leftMargin,
        24
      );


      pdf.text(
        `Type: ${typeText}`,
        leftMargin,
        30
      );


      pdf.text(
        `Transactions: ${transactions.length}`,
        leftMargin,
        36
      );


      pdf.text(
        `Generated: ${getTodayString()}`,
        pageWidth - rightMargin,
        16,
        {
          align: 'right'
        }
      );

    }


    const headerY =
      includeReportHeader
        ? 45
        : 18;


    pdf.setFontSize(8);

    pdf.setFont(
      'NotoSansTC',
      'bold'
    );


    pdf.text(
      'Date',
      columns.date,
      headerY
    );


    pdf.text(
      'Type',
      columns.type,
      headerY
    );


    pdf.text(
      'Store / Branch',
      columns.store,
      headerY
    );


    pdf.text(
      'Currency',
      columns.currency,
      headerY
    );


    pdf.text(
      'Amount',
      columns.amount,
      headerY,
      { align: 'right' }
    );

    pdf.text(
      'Deposit',
      columns.deposit,
      headerY,
      { align: 'right' }
    );

    pdf.text(
      'Total + Dep.',
      columns.totalWithDeposit,
      headerY,
      { align: 'right' }
    );


    pdf.text(
      'Category',
      columns.category,
      headerY
    );


    pdf.text(
      'Payment',
      columns.payment,
      headerY
    );


    pdf.setDrawColor(180);

    pdf.line(
      leftMargin,
      headerY + 2,
      pageWidth - rightMargin,
      headerY + 2
    );


    pdf.setFont(
      'NotoSansTC',
      'normal'
    );


    return headerY + 7;
  }


  function addPageNumber() {

    const currentPage =
      pdf.internal
        .getCurrentPageInfo()
        .pageNumber;


    pdf.setFontSize(8);

    pdf.text(
      `Page ${currentPage}`,
      pageWidth - rightMargin,
      pageHeight - 7,
      {
        align: 'right'
      }
    );

  }


  function safeText(
    value,
    maxLength
  ) {

    const text =
      String(value ?? '');


    if (
      text.length <= maxLength
    ) {
      return text;
    }


    return (
      text.slice(
        0,
        Math.max(
          0,
          maxLength - 3
        )
      ) +
      '...'
    );
  }


  // ==================================================
  // First page
  // ==================================================

  let y =
    drawPageHeader(true);


  pdf.setFontSize(8);


  // ==================================================
  // Transactions
  // ==================================================

  transactions.forEach(
    transaction => {

      const source =
        transaction.source || {};

      const transactionType =
        transaction.type === 'refund'
          ? 'Refund'
          : 'Purchase';

      const branch =
        source.branch || '';


      const storeAndBranch =
        branch
          ? `${
              transaction.store || ''
            } / ${branch}`
          : transaction.store || '';


      const amount =
        Number(
          transaction.amount || 0
        ).toFixed(2);


      const category =
        getExportCategory(transaction);

      const depositAmount =
        getExportDepositAmount(transaction);

      const depositText =
        depositAmount === null
          ? ''
          : depositAmount.toFixed(2);

      const totalWithDepositText =
        getExportTotalWithDeposit(
          transaction
        ).toFixed(2);


      const paymentMethod =
        source.paymentMethod ||
        transaction.paymentMethod ||
        '';


      // Wrap longer text according to available width.

      const storeLines =
        pdf.splitTextToSize(
          String(storeAndBranch || ''),
          54
        );

      const categoryLines =
        pdf.splitTextToSize(
          String(category || ''),
          39
        );

      const paymentLines =
        pdf.splitTextToSize(
          String(paymentMethod || ''),
          pageWidth - rightMargin - columns.payment
        );


      // Calculate the required row height.

      const maxLines =
        Math.max(
          1,
          storeLines.length,
          categoryLines.length,
          paymentLines.length
        );

      const lineHeight = 4;

      const rowHeight =
        Math.max(
          7,
          maxLines * lineHeight + 3
        );


      // Start a new page if the entire row cannot fit.

      if (
        y + rowHeight >
        pageHeight - bottomMargin
      ) {

        addPageNumber();

        pdf.addPage();

        y = drawPageHeader(false);

        pdf.setFontSize(8);

      }


      // Date

      pdf.text(
        safeText(
          transaction.transactionDate,
          12
        ),
        columns.date,
        y
      );


      // Transaction type

      pdf.text(
        transactionType,
        columns.type,
        y
      );


      // Store / Branch

      storeLines.forEach((line, index) => {

        pdf.text(
          line,
          columns.store,
          y + index * lineHeight
        );

      });


      // Currency

      pdf.text(
        safeText(
          transaction.currency,
          8
        ),
        columns.currency,
        y
      );


      // Actual expense

      pdf.text(
        amount,
        columns.amount,
        y,
        {
          align: 'right'
        }
      );


      // Deposit

      if (depositText !== '') {

        pdf.text(
          depositText,
          columns.deposit,
          y,
          {
            align: 'right'
          }
        );

      }


      // Total including deposit

      pdf.text(
        totalWithDepositText,
        columns.totalWithDeposit,
        y,
        {
          align: 'right'
        }
      );


      // Category

      categoryLines.forEach((line, index) => {

        pdf.text(
          line,
          columns.category,
          y + index * lineHeight
        );

      });


      // Payment method

      paymentLines.forEach((line, index) => {

        pdf.text(
          line,
          columns.payment,
          y + index * lineHeight
        );

      });


      // Row separator

      pdf.setDrawColor(225);

      pdf.line(
        leftMargin,
        y + rowHeight - 5,
        pageWidth - rightMargin,
        y + rowHeight - 5
      );


      y += rowHeight;

    }
  );


  // Last page number
  addPageNumber();


  // ==================================================
  // Filename
  // ==================================================

  let filenamePeriod =
    period;


  if (period === 'all') {
    filenamePeriod = 'all';
  }


  if (period === 'custom') {

    filenamePeriod =
      `${customStart || 'start'}_${
        customEnd || 'end'
      }`;

  }


  const filename =
    `transaction-history_${filenamePeriod}_${getTodayString()}.pdf`;


  pdf.save(
    filename
  );
}



// ======================================================
// Authorized User - Reported Mismatches
// ======================================================

function isReceiptAssignedToUser(
  receipt,
  userId
) {

  const confirmationUserIds =
    Array.isArray(
      receipt.confirmationUserIds
    )
      ? receipt.confirmationUserIds.filter(
          Boolean
        )
      : [];


  return (
    confirmationUserIds.includes(
      userId
    ) ||
    (
      confirmationUserIds.length === 0 &&
      receipt.confirmationUserId === userId
    )
  );
}


// ======================================================
// Load Receipt Mismatches Reported By Current User
// ======================================================

async function getAuthorizedUserReceiptMismatches({
  db,
  currentUser,
  receipts
}) {

  if (
    !db ||
    !currentUser?.uid
  ) {
    return [];
  }


  const results = [];


  // IMPORTANT:
  // Authorized Users may only read confirmation
  // subcollections for Receipts assigned to them.
  const relatedReceipts =
    receipts.filter(
      receipt =>
        isReceiptAssignedToUser(
          receipt,
          currentUser.uid
        )
    );


  for (
    const receipt
    of relatedReceipts
  ) {

    try {

      const confirmationSnapshot =
        await getDocs(
          collection(
            db,
            'receipts',
            receipt.id,
            'confirmations'
          )
        );


      confirmationSnapshot.docs
        .forEach(
          confirmationDoc => {

            const confirmation =
              confirmationDoc.data();


            // Only show mismatches actually reported
            // by the current Authorized User.
            if (
              confirmation.confirmationUserId !==
                currentUser.uid ||
              confirmation.hasMismatch !== true
            ) {
              return;
            }


            results.push({

              id:
                receipt.id,

              type:
                'receipt',

              date:
                receipt.purchaseDate || '',

              store:
                receipt.store || '—',

              amount:
                Number(
                  receipt.total || 0
                ),

              currency:
                String(
                  receipt.currency || ''
                )
                  .trim()
                  .toUpperCase(),

              reportedAmount:
                confirmation.reportedAmount,

              reportedCurrency:
                String(
                  confirmation.reportedCurrency || ''
                )
                  .trim()
                  .toUpperCase(),

              mismatchReasons:
                Array.isArray(
                  confirmation.mismatchReasons
                )
                  ? confirmation.mismatchReasons
                  : [],

              resolved:
                confirmation.mismatchResolved === true,

              confirmedAt:
                confirmation.confirmedAt || null,

              href:
                `#receipt-detail/${receipt.id}`
            });

          }
        );

    } catch (error) {

      console.error(
        `Failed to load Receipt mismatch ${receipt.id}:`,
        error
      );
    }
  }


  return results;
}


// ======================================================
// Authorized User - Unmatched Transaction Reports
// ======================================================

async function getAuthorizedUserUnmatchedReports({
  db,
  currentUser
}) {

  if (
    !db ||
    !currentUser
  ) {
    return [];
  }


  const reportQuery =
    query(
      collection(
        db,
        'unmatchedTransactions'
      ),
      where(
        'reporterUserId',
        '==',
        currentUser.uid
      )
    );


  const snapshot =
    await getDocs(
      reportQuery
    );


  return snapshot.docs.map(
    reportDoc => ({
      id:
        reportDoc.id,

      ...reportDoc.data()
    })
  );
}


// ======================================================
// Build Authorized User Mismatch List
// ======================================================

function buildAuthorizedUserMismatchHistory({
  receiptMismatches,
  transfers,
  refunds,
  unmatchedReports,
  currentUser
}) {

  const items = [];


  // --------------------------------------------------
  // Receipt mismatches
  // --------------------------------------------------

  receiptMismatches.forEach(
    mismatch => {

      items.push({
        ...mismatch
      });

    }
  );


  // --------------------------------------------------
  // Transfer mismatches
  // --------------------------------------------------

  transfers
    .filter(
      transfer =>
        transfer.confirmedBy ===
          currentUser.uid &&
        transfer.confirmationStatus ===
          'mismatch'
    )
    .forEach(
      transfer => {

        items.push({

          id:
            transfer.id,

          type:
            'transfer',

          date:
            transfer.transferDate || '',

          title:
            `${transfer.senderName || '—'} → ${
              transfer.receiverName || '—'
            }`,

          amount:
            Number(
              transfer.amount || 0
            ),

          currency:
            String(
              transfer.currency || ''
            )
              .trim()
              .toUpperCase(),

          reportedAmount:
            transfer.reportedAmount,

          reportedCurrency:
            String(
              transfer.currency || ''
            )
              .trim()
              .toUpperCase(),

          mismatchReasons:
            ['amount'],

          resolved:
            transfer.transferMismatchResolved === true,

          confirmedAt:
            transfer.confirmedAt || null,

          href:
            `#transfer-detail/${transfer.id}`
        });

      }
    );


  // --------------------------------------------------
  // Refund mismatches
  // --------------------------------------------------

  refunds
    .filter(
      refund =>
        refund.confirmedBy ===
          currentUser.uid &&
        refund.confirmationStatus ===
          'mismatch'
    )
    .forEach(
      refund => {

        items.push({

          id:
            refund.id,

          type:
            'refund',

          date:
            refund.refundDate || '',

          store:
            refund.store || '—',

          amount:
            Number(
              refund.amount || 0
            ),

          currency:
            String(
              refund.currency || ''
            )
              .trim()
              .toUpperCase(),

          reportedAmount:
            refund.reportedAmount,

          reportedCurrency:
            String(
              refund.reportedCurrency ||
              refund.currency ||
              ''
            )
              .trim()
              .toUpperCase(),

          mismatchReasons:
            ['amount'],

          resolved:
            refund.refundMismatchResolved === true,

          confirmedAt:
            refund.confirmedAt || null,

          href:
            `#refund-detail/${refund.id}`
        });

      }
    );


  // --------------------------------------------------
  // Unmatched transaction reports
  // --------------------------------------------------

  unmatchedReports.forEach(
    report => {

      items.push({

        id:
          report.id,

        type:
          'unmatched',

        date:
          report.transactionDate || '',

        store:
          report.merchant || '—',

        title:
          report.merchant || '—',

        amount:
          Number(
            report.amount || 0
          ),

        currency:
          String(
            report.currency || ''
          )
            .trim()
            .toUpperCase(),

        reportedAmount:
          null,

        reportedCurrency:
          '',

        mismatchReasons:
          ['unmatched'],

        resolved:
          report.status ===
            'resolved',

        confirmedAt:
          report.createdAt || null,

        resolutionType:
          report.resolutionType || null,

        resolutionNotes:
          report.resolutionNotes || '',

        linkedReceiptId:
          report.linkedReceiptId || null,

        href:
          report.linkedReceiptId
            ? `#receipt-detail/${report.linkedReceiptId}`
            : ''
      });

    }
  );

  
  // --------------------------------------------------
  // Newest first
  // --------------------------------------------------

  items.sort(
    (a, b) => {

      const aTime =
        a.confirmedAt?.toMillis?.() || 0;

      const bTime =
        b.confirmedAt?.toMillis?.() || 0;


      if (
        aTime !== bTime
      ) {
        return bTime - aTime;
      }


      return String(
        b.date || ''
      ).localeCompare(
        String(
          a.date || ''
        )
      );
    }
  );


  return items;
}


// ======================================================
// Authorized User Mismatch Card
// ======================================================

function authorizedUserMismatchCardHtml({
  item,
  lang
}) {

  let typeText = '';
  let title = '';
  let reasonText = '';


  // --------------------------------------------------
  // Type / Title
  // --------------------------------------------------

  if (
    item.type === 'receipt'
  ) {

    typeText =
      lang === 'zh-TW'
        ? '收據'
        : 'Receipt';

    title =
      item.store || '—';

  } else if (
    item.type === 'transfer'
  ) {

    typeText =
      lang === 'zh-TW'
        ? '轉帳'
        : 'Transfer';

    title =
      item.title || '—';

  } else if (
    item.type === 'refund'
  ) {

    typeText =
      lang === 'zh-TW'
        ? '退款'
        : 'Refund';

    title =
      item.store || '—';

  } else if (
    item.type === 'unmatched'
  ) {

    typeText =
      lang === 'zh-TW'
        ? '未找到交易'
        : 'Unmatched';

    title =
      item.title ||
      item.store ||
      '—';
  }


  // --------------------------------------------------
  // Mismatch reason
  // --------------------------------------------------

  const reasons =
    Array.isArray(
      item.mismatchReasons
    )
      ? item.mismatchReasons
      : [];


  const reasonLabels = [];


  if (
    reasons.includes('amount')
  ) {

    reasonLabels.push(
      lang === 'zh-TW'
        ? '金額不符'
        : 'Amount mismatch'
    );
  }


  if (
    reasons.includes('currencyType')
  ) {

    reasonLabels.push(
      lang === 'zh-TW'
        ? '幣別類型不符'
        : 'Currency mismatch'
    );
  }


  if (
    reasons.includes('unmatched')
  ) {

    reasonLabels.push(
      lang === 'zh-TW'
        ? '找不到對應 Receipt'
        : 'No matching Receipt'
    );
  }


  reasonText =
    reasonLabels.length > 0
      ? reasonLabels.join('、')
      : (
          lang === 'zh-TW'
            ? '回報不符'
            : 'Mismatch reported'
        );


  // --------------------------------------------------
  // Resolution
  // --------------------------------------------------

  const resolutionText =
    item.resolved
      ? (
          lang === 'zh-TW'
            ? 'Owner 已處理'
            : 'Resolved by Owner'
        )
      : (
          lang === 'zh-TW'
            ? '等待 Owner 處理'
            : 'Waiting for Owner'
        );


  let resolutionDetailText = '';


  if (
    item.type === 'unmatched' &&
    item.resolved
  ) {

    if (
      item.resolutionType ===
      'linkedReceipt'
    ) {

      resolutionDetailText =
        lang === 'zh-TW'
          ? '找到對應 Receipt'
          : 'Matching Receipt found';

    } else if (
      item.resolutionType ===
      'unrecordedTransaction'
    ) {

      resolutionDetailText =
        lang === 'zh-TW'
          ? '確認為尚未記錄的交易'
          : 'Confirmed as unrecorded transaction';

    } else if (
      item.resolutionType ===
      'invalidTransaction'
    ) {

      resolutionDetailText =
        lang === 'zh-TW'
          ? '非有效交易 / 不需處理'
          : 'Invalid / no action required';
    }
  }

  
  // --------------------------------------------------
  // Reported amount
  // --------------------------------------------------

  const hasReportedAmount =
    item.reportedAmount !== null &&
    item.reportedAmount !== undefined &&
    Number.isFinite(
      Number(
        item.reportedAmount
      )
    );


  const reportedText =
    hasReportedAmount
      ? formatMoney(
          item.reportedAmount,
          item.reportedCurrency ||
          item.currency
        )
      : '—';


  return `

    <div
      class="history-mismatch-card"
      data-mismatch-href="${escapeHtml(
        item.href || ''
      )}"
    >

      <div class="history-mismatch-main">

        <div>

          <div>

            <strong>
              ${escapeHtml(title)}
            </strong>

            <span class="muted">
              · ${escapeHtml(typeText)}
            </span>

          </div>


          <div class="muted">

            ${escapeHtml(
              item.date || '—'
            )}

            ·

            ${escapeHtml(reasonText)}

          </div>


          ${
            item.type === 'unmatched'
              ? `

                  <div class="muted">

                    ${
                      lang === 'zh-TW'
                        ? '交易金額：'
                        : 'Amount: '
                    }

                    ${escapeHtml(
                      formatMoney(
                        item.amount,
                        item.currency
                      )
                    )}

                  </div>

                `
              : `

                  <div class="muted">

                    ${
                      lang === 'zh-TW'
                        ? '原始金額：'
                        : 'Original: '
                    }

                    ${escapeHtml(
                      formatMoney(
                        item.amount,
                        item.currency
                      )
                    )}

                    ·

                    ${
                      lang === 'zh-TW'
                        ? '回報：'
                        : 'Reported: '
                    }

                    ${escapeHtml(
                      reportedText
                    )}

                  </div>

                `
          }


          <div class="muted">

            ${
              lang === 'zh-TW'
                ? '狀態：'
                : 'Status: '
            }

            ${escapeHtml(
              resolutionText
            )}

          </div>


${
            resolutionDetailText
              ? `

                  <div class="muted">

                    ${
                      lang === 'zh-TW'
                        ? '處理結果：'
                        : 'Resolution: '
                    }

                    ${escapeHtml(
                      resolutionDetailText
                    )}

                  </div>

                `
              : ''
          }


          ${
            item.type === 'unmatched' &&
            item.resolved &&
            item.resolutionNotes
              ? `

                  <div class="muted">

                    ${
                      lang === 'zh-TW'
                        ? 'Owner 備註：'
                        : 'Owner note: '
                    }

                    ${escapeHtml(
                      item.resolutionNotes
                    )}

                  </div>

                `
              : ''
          }

      </div>

    </div>
  </div>
  `;
}


// ======================================================
// Main History page
// ======================================================

export async function historyPage({
  db,
  currentUser,
  currentRole,
  lang,
  page
}) {

  page.innerHTML = `

    <section class="panel">

      <h2>
        ${
          lang === 'zh-TW'
            ? '交易紀錄'
            : 'History'
        }
      </h2>

      <p class="muted">
        ${
          lang === 'zh-TW'
            ? '正在載入交易紀錄…'
            : 'Loading history…'
        }
      </p>

    </section>
  `;


  try {

    // ==================================================
    // Load transfers
    // ==================================================

  const transfers =
    await getMyTransferHistory({
      db,
      currentUser
    });


    // ==================================================
// Load Refunds
// ==================================================

let refunds = [];


if (
  currentRole === 'owner'
) {

  refunds =
    await getAllRefunds({
      db
    });

} else {

  const refundSnapshot =
    await getDocs(
      query(
        collection(
          db,
          'refunds'
        ),
        where(
          'confirmationUserId',
          '==',
          currentUser.uid
        )
      )
    );


  refunds =
    refundSnapshot.docs.map(
      refundDoc => ({
        id: refundDoc.id,
        ...refundDoc.data()
      })
    );
}

    
    // ==================================================
    // Load receipts
    // ==================================================

    const receiptSnapshot =
      await getDocs(
        collection(
          db,
          'receipts'
        )
      );


    const receipts =
      receiptSnapshot.docs.map(
        receiptDoc => ({
          id: receiptDoc.id,
          ...receiptDoc.data()
        })
      );


    // ==================================================
// Authorized User - My Reported Mismatches
// ==================================================

let myReportedMismatches = [];


if (
  currentRole !== 'owner'
) {

  const receiptMismatches =
    await getAuthorizedUserReceiptMismatches({
      db,
      currentUser,
      receipts
    });


  const unmatchedReports =
    await getAuthorizedUserUnmatchedReports({
      db,
      currentUser
    });


  myReportedMismatches =
    buildAuthorizedUserMismatchHistory({
      receiptMismatches,
      transfers,
      refunds,
      unmatchedReports,
      currentUser
    });
}



    
    // ==================================================
    // Normalize
    // ==================================================

    const basicReceiptTransactions =
      receipts.map(
        receipt =>
          receiptToTransaction(
            receipt
          )
      );


    const receiptTransactions =
      await Promise.all(
        basicReceiptTransactions.map(
          transaction =>
            attachFxToTransaction(
              transaction
            )
        )
      );


    const refundTransactions =
  refunds.map(
    refund =>
      refundToTransaction(
        refund
      )
  );


const allTransactions = [
  ...receiptTransactions,
  ...refundTransactions
];


    allTransactions.sort(
      (a, b) =>
        String(
          b.transactionDate || ''
        ).localeCompare(
          String(
            a.transactionDate || ''
          )
        )
    );


    // ==================================================
// Transfer Records
// ==================================================

const transferRecordsHtml =

  transfers.length === 0

    ? `
        <p class="muted">
          ${
            lang === 'zh-TW'
              ? '尚無轉帳紀錄。'
              : 'No transfer records yet.'
          }
        </p>
      `

    : transfers
        .map(transfer => {

          const isIncoming =
            transfer.direction ===
            'incoming';


          const directionText =
            isIncoming
              ? (
                  lang === 'zh-TW'
                    ? '轉入'
                    : 'Incoming'
                )
              : (
                  lang === 'zh-TW'
                    ? '轉出'
                    : 'Outgoing'
                );


          let statusText = '—';


          if (
            transfer.status ===
            'pending'
          ) {

            statusText =
              isIncoming
                ? (
                    lang === 'zh-TW'
                      ? '等待你確認'
                      : 'Waiting for your confirmation'
                  )
                : (
                    lang === 'zh-TW'
                      ? '等待收款人確認'
                      : 'Waiting for receiver confirmation'
                  );

          } else if (
            transfer.status ===
            'received'
          ) {

            statusText =
              isIncoming
                ? (
                    lang === 'zh-TW'
                      ? '已確認收到'
                      : 'Received'
                  )
                : (
                    lang === 'zh-TW'
                      ? '轉帳已接收'
                      : 'Transfer received'
                  );

          } else if (
            transfer.status ===
            'mismatch'
          ) {

            statusText =
              lang === 'zh-TW'
                ? '金額不符'
                : 'Amount mismatch';
          }


          return `

            <div
              class="history-transfer-card"
              data-transfer-id="${escapeHtml(
                transfer.id
              )}"
            >

              <div class="history-transfer-main">

                <div>

                  <div>

                    <strong>
                      ${escapeHtml(
                        directionText
                      )}
                    </strong>

                    ·

                    ${escapeHtml(
                      transfer.senderName ||
                      '—'
                    )}

                    →

                    ${escapeHtml(
                      transfer.receiverName ||
                      '—'
                    )}

                  </div>


                  <div class="muted">

                    ${escapeHtml(
                      transfer.transferDate ||
                      '—'
                    )}

                    ·

                    ${escapeHtml(
                      statusText
                    )}

                  </div>


                  ${
                    transfer.status ===
                    'mismatch'

                      ? `
                          <div class="muted history-transfer-reported">

                            ${
                              lang === 'zh-TW'
                                ? '實際收到：'
                                : 'Actually received: '
                            }

                            ${escapeHtml(
                              transfer.currency ||
                              ''
                            )}

                            ${Number(
                              transfer.reportedAmount ||
                              0
                            ).toLocaleString(
                              'en-US',
                              {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2
                              }
                            )}

                          </div>
                        `

                      : ''
                  }

                </div>


                <strong>

                  ${escapeHtml(
                    transfer.currency ||
                    ''
                  )}

                  ${Number(
                    transfer.amount || 0
                  ).toLocaleString(
                    'en-US',
                    {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2
                    }
                  )}

                </strong>

              </div>

            </div>

          `;
        })
        .join('');


    // ==================================================
// Authorized User - My Reported Mismatches HTML
// ==================================================

let myReportedMismatchesHtml = '';


if (
  currentRole !== 'owner'
) {

  myReportedMismatchesHtml = `

    <section class="panel">

      <div class="history-heading-row">

        <h2>
          ${
            lang === 'zh-TW'
              ? '我的問題回報'
              : 'My Reported Issues'
          }

          ${
            myReportedMismatches.length > 0
              ? `
                  <span class="badge">
                    ${myReportedMismatches.length}
                  </span>
                `
              : ''
          }

        </h2>

      </div>


      <div
        class="history-mismatch-filters"
        id="historyMismatchFilters"
      >

        <button
          type="button"
          class="secondary history-mismatch-filter active"
          data-mismatch-type="all"
        >
          ${
            lang === 'zh-TW'
              ? '全部'
              : 'All'
          }
        </button>


        <button
          type="button"
          class="secondary history-mismatch-filter"
          data-mismatch-type="receipt"
        >
          ${
            lang === 'zh-TW'
              ? '收據'
              : 'Receipts'
          }
        </button>


        <button
          type="button"
          class="secondary history-mismatch-filter"
          data-mismatch-type="transfer"
        >
          ${
            lang === 'zh-TW'
              ? '轉帳'
              : 'Transfers'
          }
        </button>


        <button
          type="button"
          class="secondary history-mismatch-filter"
          data-mismatch-type="refund"
        >
          ${
            lang === 'zh-TW'
              ? '退款'
              : 'Refunds'
          }
        </button>

        <button
          type="button"
          class="secondary history-mismatch-filter"
          data-mismatch-type="unmatched"
        >
          ${
            lang === 'zh-TW'
              ? '未找到交易'
              : 'Unmatched'
          }
        </button>

      </div>


      <div
        id="historyMismatchMessage"
        class="muted"
      ></div>


      <div
        id="historyMismatchList"
        class="history-mismatch-list"
      ></div>

    </section>
  `;
}

    
    // ==================================================
    // Page
    // ==================================================

    page.innerHTML = `

      <section class="panel">

        <h2>
          ${
            lang === 'zh-TW'
              ? '轉帳紀錄'
              : 'Transfers'
          }
        </h2>

        ${transferRecordsHtml}

      </section>


      <section class="panel">

        <div class="history-heading-row">

          <h2>
            ${
              lang === 'zh-TW'
                ? '交易歷史'
                : 'Transaction History'
            }
          </h2>

          <div class="history-export-buttons">

  <button
    id="historyExportExcelButton"
    type="button"
    class="secondary"
  >
    ${
      lang === 'zh-TW'
        ? '匯出 Excel'
        : 'Export Excel'
    }
  </button>


  <button
    id="historyExportPdfButton"
    type="button"
    class="secondary"
  >
    ${
      lang === 'zh-TW'
        ? '匯出 PDF'
        : 'Export PDF'
    }
  </button>

</div>

        </div>


        <div class="history-filters">

        <div class="field">
  <label for="historyStoreSearch" class="field-label">
    ${lang === 'zh-TW' ? '商店搜尋' : 'Store Search'}
  </label>
  <input
    id="historyStoreSearch"
    type="search"
    placeholder="${lang === 'zh-TW' ? '搜尋商店名稱...' : 'Search store name...'}"
    autocomplete="off"
  >
</div>

<div class="field">
  <label for="historyCurrency" class="field-label">
    ${lang === 'zh-TW' ? '幣別' : 'Currency'}
  </label>
  <select id="historyCurrency">
    <option value="all">
      ${lang === 'zh-TW' ? '所有幣別' : 'All currencies'}
    </option>
    ${[...new Set(
      allTransactions
        .map(t => t.currency)
        .filter(Boolean)
    )].sort().map(currency => `
      <option value="${escapeHtml(currency)}">
        ${escapeHtml(currency)}
      </option>
    `).join('')}
  </select>
</div>


          <div class="field">

            <label
              for="historyPeriod"
              class="field-label"
            >
              ${
                lang === 'zh-TW'
                  ? '期間'
                  : 'Period'
              }
            </label>

            <select id="historyPeriod">

  <option value="1m" selected>
    ${
      lang === 'zh-TW'
        ? '最近 1 個月'
        : 'Last 1 month'
    }
  </option>

  <option value="3m">
    ${
      lang === 'zh-TW'
        ? '最近 3 個月'
        : 'Last 3 months'
    }
  </option>

  <option value="6m">
    ${
      lang === 'zh-TW'
        ? '最近 6 個月'
        : 'Last 6 months'
    }
  </option>

  <option value="12m">
    ${
      lang === 'zh-TW'
        ? '最近 12 個月'
        : 'Last 12 months'
    }
  </option>

  <option value="custom">
    ${
      lang === 'zh-TW'
        ? '自訂區間'
        : 'Custom range'
    }
  </option>

  <option value="all">
    ${
      lang === 'zh-TW'
        ? '所有交易'
        : 'All transactions'
    }
  </option>

</select>
          </div>


          <div class="field">

            <label
              for="historyType"
              class="field-label"
            >
              ${
                lang === 'zh-TW'
                  ? '類型'
                  : 'Type'
              }
            </label>

            <select id="historyType">

              <option value="all">
                ${
                  lang === 'zh-TW'
                    ? '全部'
                    : 'All'
                }
              </option>

              <option value="receipt">
                ${
                  lang === 'zh-TW'
                    ? '消費'
                    : 'Purchases'
                }
              </option>

              <option value="refund">
                ${
                  lang === 'zh-TW'
                    ? '退款'
                    : 'Refunds'
                }
              </option>

            </select>

          </div>

        </div>


        <div
          id="historyCustomRange"
          class="history-custom-range"
          hidden
        >

          <div class="field">

            <label
              for="historyStartDate"
              class="field-label"
            >
              ${
                lang === 'zh-TW'
                  ? '開始日期'
                  : 'Start date'
              }
            </label>

            <input
              id="historyStartDate"
              type="date"
            >

          </div>


          <div class="field">

            <label
              for="historyEndDate"
              class="field-label"
            >
              ${
                lang === 'zh-TW'
                  ? '結束日期'
                  : 'End date'
              }
            </label>

            <input
              id="historyEndDate"
              type="date"
            >

          </div>

        </div>


<div class="card" style="margin: 12px 0; padding: 14px;">
  <label class="field-label">
    ${lang === 'zh-TW' ? '金額範圍' : 'Amount Range'}
  </label>

  <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:10px;">
    <div class="field" style="flex:1;min-width:130px;">
      <label for="historyAmountMin">
        ${lang === 'zh-TW' ? '最低金額' : 'Minimum'}
      </label>
      <input id="historyAmountMin" type="number" min="0" step="0.01">
    </div>

    <div class="field" style="flex:1;min-width:130px;">
      <label for="historyAmountMax">
        ${lang === 'zh-TW' ? '最高金額' : 'Maximum'}
      </label>
      <input id="historyAmountMax" type="number" min="0" step="0.01">
    </div>
  </div>

  <div class="history-dual-range" id="historyDualRange">
  <div class="history-range-track"></div>
  <div class="history-range-selected" id="historyRangeSelected"></div>

  <input
    id="historyAmountMinSlider"
    type="range"
    min="0"
    max="100"
    step="0.01"
    value="0"
    aria-label="Minimum amount"
  >

  <input
    id="historyAmountMaxSlider"
    type="range"
    min="0"
    max="100"
    step="0.01"
    value="100"
    aria-label="Maximum amount"
  >
</div>

  <p id="historyAmountMessage" class="muted"></p>
</div>

<button
  id="historyResetFilters"
  type="button"
  class="secondary"
  style="width:auto;margin-bottom:14px;"
>
  ${lang === 'zh-TW' ? '重設篩選條件' : 'Reset Filters'}
</button>


        <div
          id="historyFilterMessage"
          class="muted"
        ></div>


        <div
  id="historyTransactionList"
  class="history-transaction-list"
></div>

</section>


${myReportedMismatchesHtml}

`;


    // ==================================================
    // DOM
    // ==================================================

    const periodSelect =
      page.querySelector(
        '#historyPeriod'
      );


    const typeSelect =
      page.querySelector(
        '#historyType'
      );


    const customRange =
      page.querySelector(
        '#historyCustomRange'
      );


    const startDateInput =
      page.querySelector(
        '#historyStartDate'
      );


    const endDateInput =
      page.querySelector(
        '#historyEndDate'
      );


    const list =
      page.querySelector(
        '#historyTransactionList'
      );


    const filterMessage =
      page.querySelector(
        '#historyFilterMessage'
      );

    
    const exportExcelButton =
  page.querySelector(
    '#historyExportExcelButton'
  );


const exportPdfButton =
  page.querySelector(
    '#historyExportPdfButton'
  );


    const storeSearch = page.querySelector('#historyStoreSearch');
const currencySelect = page.querySelector('#historyCurrency');

const amountMinInput = page.querySelector('#historyAmountMin');
const amountMaxInput = page.querySelector('#historyAmountMax');

const amountMinSlider = page.querySelector('#historyAmountMinSlider');
const amountMaxSlider = page.querySelector('#historyAmountMaxSlider');

const amountMessage = page.querySelector('#historyAmountMessage');
const resetFiltersButton = page.querySelector('#historyResetFilters');

let amountRangeMax = 0;
    const dualRange = page.querySelector('#historyDualRange');

function updateDualRangeVisual() {
  const min = Number(amountMinSlider.value) || 0;
  const max = Number(amountMaxSlider.value) || 0;

  const lower = amountRangeMax > 0
    ? (min / amountRangeMax) * 100
    : 0;

  const upper = amountRangeMax > 0
    ? (max / amountRangeMax) * 100
    : 100;

  dualRange.style.setProperty(
    '--range-start',
    `${lower}%`
  );

  dualRange.style.setProperty(
    '--range-end',
    `${upper}%`
  );

  // When thumbs overlap, keep the active thumb accessible.
  amountMinSlider.style.zIndex =
    min >= max ? '3' : '2';

  amountMaxSlider.style.zIndex =
    min >= max ? '2' : '3';
}

function updateAmountRange() {
  const currency = currencySelect.value;

  const matching = allTransactions.filter(t =>
    currency === 'all' || t.currency === currency
  );

  amountRangeMax = Math.max(
    0,
    ...matching.map(t => {
      const amount = Number(t.amount);
      return Number.isFinite(amount) ? Math.abs(amount) : 0;
    })
  );

  amountRangeMax = Math.ceil(amountRangeMax * 100) / 100;

  amountMinInput.value = '0';
  amountMaxInput.value = String(amountRangeMax);

  for (const slider of [amountMinSlider, amountMaxSlider]) {
    slider.min = '0';
    slider.max = String(amountRangeMax);
  }

  amountMinSlider.value = '0';
  amountMaxSlider.value = String(amountRangeMax);

  const disabled = currency === 'all';

  for (const control of [
    amountMinInput,
    amountMaxInput,
    amountMinSlider,
    amountMaxSlider
  ]) {
    control.disabled = disabled;
  }

  amountMessage.textContent = disabled
    ? (lang === 'zh-TW'
        ? '請先選擇單一幣別，再設定金額範圍。'
        : 'Select one currency to filter by amount.')
    : `${currency} 0 – ${amountRangeMax}`;
  updateDualRangeVisual();
}

function syncAmountControls(changed) {
  const readAmount = (input, fallback) => {
    if (input.value.trim() === '') return fallback;
    const value = Number(input.value);
    return Number.isFinite(value) ? value : fallback;
  };

  let min = readAmount(amountMinInput, 0);
  let max = readAmount(amountMaxInput, amountRangeMax);

  min = Math.max(0, Math.min(min, amountRangeMax));
  max = Math.max(0, Math.min(max, amountRangeMax));

  if (min > max) {
    if (changed === 'min') max = min;
    else min = max;
  }

  amountMinInput.value = String(min);
  amountMaxInput.value = String(max);

  amountMinSlider.value = String(min);
  amountMaxSlider.value = String(max);

  amountMessage.textContent =
    `${currencySelect.value} ${min} – ${max}`;

  updateDualRangeVisual();
  renderTransactions();
}

storeSearch.addEventListener('input', renderTransactions);

currencySelect.addEventListener('change', () => {
  updateAmountRange();
  renderTransactions();
});

amountMinInput.addEventListener('change', () =>
  syncAmountControls('min')
);

amountMaxInput.addEventListener('change', () =>
  syncAmountControls('max')
);

amountMinSlider.addEventListener('input', () => {
  amountMinInput.value = amountMinSlider.value;
  syncAmountControls('min');
});

amountMaxSlider.addEventListener('input', () => {
  amountMaxInput.value = amountMaxSlider.value;
  syncAmountControls('max');
});

resetFiltersButton.addEventListener('click', () => {
  storeSearch.value = '';
  currencySelect.value = 'all';
  periodSelect.value = '1m';
  typeSelect.value = 'all';

  syncPeriodDates();
  updateAmountRange();
  renderTransactions();
});

    
    function syncPeriodDates() {

  const period =
    periodSelect.value;


  if (period === 'all') {

    customRange.hidden = true;

    startDateInput.value = '';
    endDateInput.value = '';

    return;
  }


  customRange.hidden = false;


  if (period === '1m') {

    startDateInput.value =
      getMonthsAgoString(1);

    endDateInput.value =
      getTodayString();

    return;
  }


  if (period === '3m') {

    startDateInput.value =
      getMonthsAgoString(3);

    endDateInput.value =
      getTodayString();

    return;
  }


  if (period === '6m') {

    startDateInput.value =
      getMonthsAgoString(6);

    endDateInput.value =
      getTodayString();

    return;
  }


  if (period === '12m') {

    startDateInput.value =
      getMonthsAgoString(12);

    endDateInput.value =
      getTodayString();

    return;
  }


  if (period === 'custom') {

    customRange.hidden = false;

  }
}


    // ==================================================
    // Render filtered transactions
    // ==================================================

    let currentVisibleTransactions = [];

    function renderTransactions() {

      const period =
        periodSelect.value;


      const type =
        typeSelect.value;


      let visibleTransactions =
        filterByPeriod(
          allTransactions,
          period,
          startDateInput.value,
          endDateInput.value
        );


      visibleTransactions =
  filterByType(
    visibleTransactions,
    type
  );

// Store name search
const storeKeyword =
  storeSearch.value.trim().toLocaleLowerCase();

if (storeKeyword) {
  visibleTransactions = visibleTransactions.filter(t =>
    String(t.store || '')
      .toLocaleLowerCase()
      .includes(storeKeyword)
  );
}

// Currency filter
const selectedCurrency = currencySelect.value;

if (selectedCurrency !== 'all') {
  visibleTransactions = visibleTransactions.filter(t =>
    t.currency === selectedCurrency
  );

  // Amount filter, using the transaction amount.
  const minAmount = Number(amountMinInput.value);
  const maxAmount = Number(amountMaxInput.value);

  visibleTransactions = visibleTransactions.filter(t => {
    const amount = Math.abs(Number(t.amount));

    return Number.isFinite(amount) &&
      amount >= minAmount &&
      amount <= maxAmount;
  });
}

// Keep filtered data for Excel and PDF exports.
currentVisibleTransactions =
  [...visibleTransactions];

      visibleTransactions.sort(
        (a, b) =>
          String(
            b.transactionDate || ''
          ).localeCompare(
            String(
              a.transactionDate || ''
            )
          )
      );


      // Custom date validation
      if (
        period === 'custom' &&
        startDateInput.value &&
        endDateInput.value &&
        startDateInput.value >
          endDateInput.value
      ) {

        filterMessage.textContent =
          lang === 'zh-TW'
            ? '開始日期不能晚於結束日期。'
            : 'Start date cannot be later than end date.';


        list.innerHTML = '';

        return;
      }


      filterMessage.textContent =
        lang === 'zh-TW'
          ? `共 ${visibleTransactions.length} 筆交易`
          : `${visibleTransactions.length} transactions`;


      if (
        visibleTransactions.length === 0
      ) {

        list.innerHTML = `

          <p class="muted">
            ${
              lang === 'zh-TW'
                ? '這個篩選條件下沒有交易紀錄。'
                : 'No transactions match these filters.'
            }
          </p>
        `;

        return;
      }


      list.innerHTML =
        visibleTransactions
          .map(
            transaction =>
              transactionCardHtml({
                transaction,
                lang
              })
          )
          .join('');


      
// Receipt cards open Receipt Detail
      list
        .querySelectorAll(
          '[data-transaction-type="receipt"]'
        )
        .forEach(card => {

          card.onclick = () => {

            const receiptId =
              card.dataset
                .transactionId;


            if (!receiptId) {
              return;
            }


            location.hash =
              `#receipt-detail/${receiptId}`;
          };

        });


      // Refund cards open Refund Detail
      list
        .querySelectorAll(
          '[data-transaction-type="refund"]'
        )
        .forEach(card => {

          card.onclick = () => {

            const refundId =
              card.dataset
                .transactionId;


            if (!refundId) {
              return;
            }


            location.hash =
              `#refund-detail/${refundId}`;
          };

        });

    }

    

    // ==================================================
// Authorized User - Render My Reported Mismatches
// ==================================================

function renderMyReportedMismatches(
  type = 'all'
) {

  if (
    currentRole === 'owner'
  ) {
    return;
  }


  const mismatchList =
    page.querySelector(
      '#historyMismatchList'
    );


  const mismatchMessage =
    page.querySelector(
      '#historyMismatchMessage'
    );


  if (
    !mismatchList ||
    !mismatchMessage
  ) {
    return;
  }


  const visibleItems =
    type === 'all'
      ? [...myReportedMismatches]
      : myReportedMismatches.filter(
          item =>
            item.type === type
        );


  mismatchMessage.textContent =
    lang === 'zh-TW'
      ? `共 ${visibleItems.length} 筆問題回報`
      : `${visibleItems.length} reported issues`;


  if (
    visibleItems.length === 0
  ) {

    mismatchList.innerHTML = `

      <p class="muted">
        ${
          lang === 'zh-TW'
            ? '目前沒有符合條件的問題回報。'
            : 'No reported issues match this filter.'
        }
      </p>
    `;

    return;
  }


  mismatchList.innerHTML =
    visibleItems
      .map(
        item =>
          authorizedUserMismatchCardHtml({
            item,
            lang
          })
      )
      .join('');


  // ----------------------------------------------
  // Open original detail
  // ----------------------------------------------

  mismatchList
    .querySelectorAll(
      '.history-mismatch-card'
    )
    .forEach(
      card => {

        card.onclick = () => {

          const href =
            card.dataset
              .mismatchHref;


          if (!href) {
            return;
          }


          location.hash =
            href;
        };

      }
    );
}

    
    // ==================================================
    // Events
    // ==================================================

    // ==================================================
// Authorized User - Mismatch Filter Events
// ==================================================

if (
  currentRole !== 'owner'
) {

  page
    .querySelectorAll(
      '.history-mismatch-filter'
    )
    .forEach(
      button => {

        button.onclick = () => {

          const type =
            button.dataset
              .mismatchType ||
            'all';


          page
            .querySelectorAll(
              '.history-mismatch-filter'
            )
            .forEach(
              filterButton => {

                filterButton.classList
                  .remove(
                    'active'
                  );

              }
            );


          button.classList.add(
            'active'
          );


          renderMyReportedMismatches(
            type
          );
        };

      }
    );
}

    
    periodSelect.onchange = () => {

  syncPeriodDates();

  renderTransactions();

};


    typeSelect.onchange =
      renderTransactions;


    function handleManualDateChange() {

  if (
    periodSelect.value !== 'custom'
  ) {
    periodSelect.value =
      'custom';
  }


  renderTransactions();
}


startDateInput.onchange =
  handleManualDateChange;


endDateInput.onchange =
  handleManualDateChange;

    exportExcelButton.onclick = () => {

  exportTransactionsToExcel({

    transactions:
      currentVisibleTransactions,

    period:
      periodSelect.value,

    type:
      typeSelect.value,

    customStart:
      startDateInput.value,

    customEnd:
      endDateInput.value,

    lang

  });

};


exportPdfButton.onclick = async () => {

  try {
  exportPdfButton.disabled = true;

  await exportTransactionsToPdf({

    transactions:
      currentVisibleTransactions,

    period:
      periodSelect.value,

    type:
      typeSelect.value,

    customStart:
      startDateInput.value,

    customEnd:
      endDateInput.value,

    lang

  });
} catch (error) {
  console.error('PDF export failed:', error);

  alert(
    lang === 'zh-TW'
      ? 'PDF 匯出失敗，請確認中文字型檔已正確上傳。'
      : 'PDF export failed. Please check the Chinese font file.'
  );

} finally {
  exportPdfButton.disabled = false;
}

};



    // First render
syncPeriodDates();
updateAmountRange();
renderTransactions();


if (
  currentRole !== 'owner'
) {

  renderMyReportedMismatches(
    'all'
  );
}


  } catch (error) {

    console.error(
      'History load error:',
      error
    );


    page.innerHTML = `

      <section class="panel">

        <h2>
          ${
            lang === 'zh-TW'
              ? '交易紀錄'
              : 'History'
          }
        </h2>

        <p class="muted">
          ${
            lang === 'zh-TW'
              ? '無法載入交易紀錄。'
              : 'Unable to load history.'
          }
        </p>

      </section>
    `;
  }
}



// ==================================================
// Transfer Detail Links
// ==================================================

page
  .querySelectorAll(
    '.history-transfer-card'
  )
  .forEach(card => {

    card.onclick = () => {

      const transferId =
        card.dataset.transferId;


      if (!transferId) {
        return;
      }


      location.hash =
        `#transfer-detail/${transferId}`;
    };
  });
