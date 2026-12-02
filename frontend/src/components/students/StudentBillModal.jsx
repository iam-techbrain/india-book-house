import React, { useState } from 'react';
import { Printer, Receipt, X, Settings2 } from 'lucide-react';
import { APP_NAME } from '../../config/appConfig';

const REPORT_SIZES = [
  { id: 'A4', label: 'A4 Standard Invoice' },
  { id: '80mm', label: '80mm Thermal Receipt' },
  { id: '58mm', label: '58mm Thermal Receipt' }
];

const SHOP_SETTINGS_KEY = 'ibh_bill_shop_settings';
const REPORT_SIZE_KEY = 'ibh_bill_report_size';

function loadShopSettings() {
  const defaultBrand = APP_NAME && APP_NAME !== 'N/A' ? APP_NAME : 'INDIA BOOK CENTRE';
  try {
    const raw = localStorage.getItem(SHOP_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        shopName: parsed.shopName || defaultBrand,
        address: parsed.address || '',
        phone: parsed.phone || '',
        gstNo: parsed.gstNo || ''
      };
    }
  } catch (e) {
    // Fallback cleanly to default shop header
  }
  return {
    shopName: defaultBrand,
    address: '',
    phone: '',
    gstNo: ''
  };
}

// Student Tax Invoice & Thermal Receipt Modal supporting A4 and 80mm/58mm POS roll formats
export default function StudentBillModal({ student, onClose }) {
  const [reportSize, setReportSize] = useState(() => {
    return localStorage.getItem(REPORT_SIZE_KEY) || '80mm';
  });
  const [shopInfo, setShopInfo] = useState(loadShopSettings);
  const [isEditingShop, setIsEditingShop] = useState(false);

  if (!student) return null;

  let allItems = student.items_checklist || student.items || [];
  if (typeof allItems === 'string') {
    try {
      allItems = JSON.parse(allItems);
    } catch (e) {
      allItems = [];
    }
  }
  if (!Array.isArray(allItems)) allItems = [];

  const purchasedItems = allItems.filter((it) => it && (it.purchased === true || it.status === 'YES'));
  const bookItems = purchasedItems.filter((it) => (it.item_type || 'BOOK').toUpperCase() === 'BOOK');
  const otherItems = purchasedItems.filter((it) => (it.item_type || 'BOOK').toUpperCase() !== 'BOOK');

  const calcSubtotal = (list) => list.reduce((sum, it) => {
    const qty = Math.max(1, parseInt(it.qty) || 1);
    const price = parseFloat(it.price) || 0;
    return sum + (parseFloat(it.subtotal) || price * qty);
  }, 0);

  const booksTotalA = calcSubtotal(bookItems);
  const otherTotalB = calcSubtotal(otherItems);
  const grandTotal = booksTotalA + otherTotalB;

  const concession = Math.max(0, parseFloat(student.concession) || 0);
  const netPayable = Math.max(0, grandTotal - concession);
  const paidAmount = Math.max(0, parseFloat(student.paid_amount) || 0);
  const dueAmount = Math.max(0, netPayable - paidAmount);

  let paymentStatus = 'UNPAID';
  if (dueAmount === 0 && netPayable > 0) paymentStatus = 'PAID';
  else if (paidAmount > 0 && dueAmount > 0) paymentStatus = 'PARTIAL';

  const billNo = `INV-${student.school_id || '1'}-${student.student_id || student.id}`;
  const billDate = student.entry_date || new Date().toISOString().split('T')[0];
  const classTitle = student.class_grade || `Class ${student.class_id}`;

  const handleSelectSize = (sizeId) => {
    setReportSize(sizeId);
    localStorage.setItem(REPORT_SIZE_KEY, sizeId);
  };

  const handleSaveShopInfo = (e) => {
    e.preventDefault();
    localStorage.setItem(SHOP_SETTINGS_KEY, JSON.stringify(shopInfo));
    setIsEditingShop(false);
  };

  // Ordered rows: Group A (Books) -> Total A -> Group B (Notebooks / Stationery)
  let slCounter = 0;
  const orderedRows = [
    ...bookItems.map((it) => ({ ...it, sl: ++slCounter })),
    ...(bookItems.length > 0 && otherItems.length > 0
      ? [{ isSubtotalRow: true, label: 'Total A', amount: booksTotalA }]
      : []),
    ...otherItems.map((it) => ({ ...it, sl: ++slCounter }))
  ];

  const isThermal = reportSize === '80mm' || reportSize === '58mm';

  const handlePrint = () => {
    const esc = (v) => String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    const buildA4Html = () => {
      const rowsHtml = orderedRows.length === 0
        ? `<tr><td colspan="6" style="text-align:center;padding:18px;color:#64748b;">No items marked purchased.</td></tr>`
        : orderedRows.map((row) => {
            if (row.isSubtotalRow) {
              return `
                <tr class="subtotal-row">
                  <td></td>
                  <td style="text-align:center;font-weight:bold;">${esc(row.label)}</td>
                  <td></td>
                  <td></td>
                  <td></td>
                  <td style="text-align:right;font-weight:bold;">${row.amount.toFixed(2)}</td>
                </tr>
              `;
            }
            const qty = Math.max(1, parseInt(row.qty) || 1);
            const price = parseFloat(row.price) || 0;
            const amount = parseFloat(row.subtotal) || (price * qty);
            const gst = row.gst_rate || row.gst || '';
            return `
              <tr>
                <td style="text-align:center;">${row.sl}</td>
                <td>${esc(row.name)}</td>
                <td style="text-align:right;">${price.toFixed(2)}</td>
                <td style="text-align:center;">${qty}</td>
                <td style="text-align:center;">${esc(gst)}</td>
                <td style="text-align:right;">${amount.toFixed(2)}</td>
              </tr>
            `;
          }).join('');

      return `
        <!DOCTYPE html>
        <html>
          <head>
            <title>${esc(billNo)} - ${esc(student.student_name)}</title>
            <style>
              @page { size: A4 portrait; margin: 12mm; }
              body { font-family: Arial, Helvetica, sans-serif; color: #000; margin: 0; padding: 8px; font-size: 12px; }
              .inv-title { text-align: center; font-weight: bold; font-size: 13px; letter-spacing: 0.5px; margin-bottom: 4px; }
              .shop-name { font-size: 18px; font-weight: 800; text-transform: uppercase; margin: 2px 0; }
              .shop-sub { font-size: 11px; font-weight: 600; margin: 2px 0; }
              .shop-meta { display: flex; justify-content: space-between; font-size: 11px; font-weight: 600; margin-top: 4px; }
              .class-row { display: flex; justify-content: space-between; align-items: baseline; margin: 8px 0 6px; }
              .class-big { font-size: 20px; font-weight: 800; }
              .stu-box { font-size: 11px; line-height: 1.45; text-align: right; }
              table { width: 100%; border-collapse: collapse; margin-top: 4px; }
              th, td { border: 1px solid #000; padding: 4px 6px; font-size: 11.5px; }
              th { font-weight: 700; text-align: center; background: #f8fafc; }
              .subtotal-row td { font-weight: 700; background: #f8fafc; }
              .grand-row td { font-weight: 800; font-size: 14px; }
              .summary-note { margin-top: 8px; display: flex; justify-content: space-between; font-size: 11.5px; }
              .fee-box { border: 1px solid #000; padding: 6px 10px; min-width: 240px; }
              .fee-line { display: flex; justify-content: space-between; padding: 2px 0; }
              .sign { margin-top: 30px; text-align: right; font-size: 11px; font-weight: bold; }
            </style>
          </head>
          <body>
            <div class="inv-title">TAX INVOICE</div>
            <div class="shop-name">${esc(shopInfo.shopName)}</div>
            ${shopInfo.address ? `<div class="shop-sub">${esc(shopInfo.address)}</div>` : ''}
            <div class="shop-meta">
              <span>${shopInfo.phone ? `PHONE NO. ${esc(shopInfo.phone)}` : `BILL NO: ${esc(billNo)}`}</span>
              <span>${shopInfo.gstNo ? `GST: ${esc(shopInfo.gstNo)}` : `DATE: ${esc(billDate)}`}</span>
            </div>

            <div class="class-row">
              <div class="class-big">${esc(classTitle)}</div>
              <div class="stu-box">
                <div><strong>Student:</strong> ${esc(student.student_name)} (${esc(student.student_id)})</div>
                <div><strong>School:</strong> ${esc(student.school_name || '-')} &bull; Sec ${esc(student.section || 'A')}</div>
                <div><strong>Bill:</strong> ${esc(billNo)} &bull; <strong>Date:</strong> ${esc(billDate)}</div>
              </div>
            </div>

            <table>
              <thead>
                <tr>
                  <th style="width:48px;">SL.NO.</th>
                  <th style="text-align:left;">PARTICULARS</th>
                  <th style="width:72px;">Price</th>
                  <th style="width:48px;">QTY</th>
                  <th style="width:52px;">GST</th>
                  <th style="width:86px;">Amount</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
                <tr class="grand-row">
                  <td></td>
                  <td style="text-align:center;">Grand Total</td>
                  <td></td>
                  <td></td>
                  <td></td>
                  <td style="text-align:right;">${grandTotal.toFixed(2)}</td>
                </tr>
              </tbody>
            </table>

            <div class="summary-note">
              <div>
                ${student.father_name ? `<div><strong>Father:</strong> ${esc(student.father_name)}</div>` : ''}
                ${student.remarks ? `<div><strong>Remarks:</strong> ${esc(student.remarks)}</div>` : ''}
                <div><strong>Status:</strong> ${esc(paymentStatus)}</div>
              </div>
              <div class="fee-box">
                ${concession > 0 ? `<div class="fee-line"><span>Concession${student.concession_reason ? ` (${esc(student.concession_reason)})` : ''}:</span><span>-${concession.toFixed(2)}</span></div>` : ''}
                <div class="fee-line" style="font-weight:bold;"><span>Net Payable:</span><span>₹${netPayable.toFixed(2)}</span></div>
                <div class="fee-line"><span>Paid Amount:</span><span>₹${paidAmount.toFixed(2)}</span></div>
                <div class="fee-line" style="font-weight:bold;"><span>Due Balance:</span><span>₹${dueAmount.toFixed(2)}</span></div>
              </div>
            </div>

            <div class="sign">Authorized Signatory</div>
          </body>
        </html>
      `;
    };

    const buildThermalHtml = (paperWidth) => {
      const isNarrow = paperWidth === '58mm';
      const rowsHtml = orderedRows.length === 0
        ? `<tr><td colspan="4" style="text-align:center;padding:8px 0;">No items issued</td></tr>`
        : orderedRows.map((row) => {
            if (row.isSubtotalRow) {
              return `
                <tr style="border-top:1px dashed #000;border-bottom:1px dashed #000;font-weight:bold;">
                  <td></td>
                  <td>${esc(row.label)}</td>
                  <td></td>
                  <td style="text-align:right;">${row.amount.toFixed(2)}</td>
                </tr>
              `;
            }
            const qty = Math.max(1, parseInt(row.qty) || 1);
            const price = parseFloat(row.price) || 0;
            const amount = parseFloat(row.subtotal) || (price * qty);
            return `
              <tr>
                <td style="vertical-align:top;">${row.sl}.</td>
                <td>
                  <div>${esc(row.name)}</div>
                  <div style="font-size:${isNarrow ? '9px' : '10px'};color:#333;">@${price.toFixed(2)}</div>
                </td>
                <td style="text-align:center;vertical-align:top;">${qty}</td>
                <td style="text-align:right;vertical-align:top;">${amount.toFixed(2)}</td>
              </tr>
            `;
          }).join('');

      return `
        <!DOCTYPE html>
        <html>
          <head>
            <title>${esc(billNo)} - Receipt</title>
            <style>
              @page { size: ${paperWidth} auto; margin: 2mm; }
              * { box-sizing: border-box; }
              body {
                font-family: 'Courier New', Courier, monospace;
                width: ${isNarrow ? '54mm' : '74mm'};
                margin: 0 auto;
                padding: 4px;
                color: #000;
                font-size: ${isNarrow ? '10px' : '11.5px'};
                line-height: 1.3;
              }
              .center { text-align: center; }
              .bold { font-weight: bold; }
              .dash { border-top: 1px dashed #000; margin: 5px 0; }
              .kv { display: flex; justify-content: space-between; gap: 4px; }
              table { width: 100%; border-collapse: collapse; margin: 4px 0; }
              th, td { padding: 2px 1px; font-size: ${isNarrow ? '9.5px' : '11px'}; }
              th { border-top: 1px dashed #000; border-bottom: 1px dashed #000; text-align: left; }
            </style>
          </head>
          <body>
            <div class="center bold" style="font-size:${isNarrow ? '11px' : '13px'};">TAX INVOICE / RECEIPT</div>
            <div class="center bold">${esc(shopInfo.shopName)}</div>
            ${shopInfo.address ? `<div class="center">${esc(shopInfo.address)}</div>` : ''}
            ${shopInfo.phone ? `<div class="center">PH: ${esc(shopInfo.phone)}</div>` : ''}
            ${shopInfo.gstNo ? `<div class="center">GST: ${esc(shopInfo.gstNo)}</div>` : ''}
            <div class="dash"></div>
            <div class="kv"><span>Bill: ${esc(billNo)}</span><span>${esc(billDate)}</span></div>
            <div>School: ${esc(student.school_name || '-')}</div>
            <div class="bold">Class: ${esc(classTitle)} (${esc(student.section || 'A')})</div>
            <div>Student: ${esc(student.student_name)}</div>
            <div>ID: ${esc(student.student_id)}</div>
            <table>
              <thead>
                <tr>
                  <th style="width:20px;">#</th>
                  <th>ITEM</th>
                  <th style="width:24px;text-align:center;">Q</th>
                  <th style="width:52px;text-align:right;">AMT</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
            <div class="dash"></div>
            <div class="kv bold" style="font-size:${isNarrow ? '11px' : '13px'};">
              <span>GRAND TOTAL</span>
              <span>₹${grandTotal.toFixed(2)}</span>
            </div>
            ${concession > 0 ? `<div class="kv"><span>CONCESSION</span><span>-₹${concession.toFixed(2)}</span></div>` : ''}
            <div class="kv bold"><span>NET PAYABLE</span><span>₹${netPayable.toFixed(2)}</span></div>
            <div class="kv"><span>PAID</span><span>₹${paidAmount.toFixed(2)}</span></div>
            <div class="kv bold"><span>DUE BALANCE</span><span>₹${dueAmount.toFixed(2)}</span></div>
            <div class="dash"></div>
            <div class="center bold">STATUS: ${esc(paymentStatus)}</div>
            ${student.remarks ? `<div class="center">Note: ${esc(student.remarks)}</div>` : ''}
            <div class="center" style="margin-top:6px;">** Thank You **</div>
          </body>
        </html>
      `;
    };

    const html = isThermal ? buildThermalHtml(reportSize) : buildA4Html();
    const winSize = isThermal ? 'width=420,height=760' : 'width=920,height=780';
    const printWin = window.open('', '_blank', winSize);
    if (!printWin) {
      window.print();
      return;
    }
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 220);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className={`bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-h-[92vh] flex flex-col overflow-hidden ${
        isThermal ? 'max-w-xl' : 'max-w-4xl'
      }`}>
        {/* Top Controls Bar */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Student Bill &amp; Print Format</h3>
              <p className="text-[11px] text-slate-500">
                Select specific report size type before printing ({billNo})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Report Size Selector */}
            <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-1">
              {REPORT_SIZES.map((sz) => (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() => handleSelectSize(sz.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                    reportSize === sz.id
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {sz.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setIsEditingShop((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold"
              title="Edit Header Shop Name, Address, Phone & GST"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Shop Header</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 transition"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Optional Editable Shop Header Panel */}
        {isEditingShop && (
          <form onSubmit={handleSaveShopInfo} className="px-5 py-3 bg-indigo-50/60 border-b border-indigo-200 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
            <input
              type="text"
              value={shopInfo.shopName}
              onChange={(e) => setShopInfo({ ...shopInfo, shopName: e.target.value })}
              placeholder="Shop / Publisher Name"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold outline-none"
            />
            <input
              type="text"
              value={shopInfo.address}
              onChange={(e) => setShopInfo({ ...shopInfo, address: e.target.value })}
              placeholder="Shop Address (Optional)"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white outline-none"
            />
            <input
              type="text"
              value={shopInfo.phone}
              onChange={(e) => setShopInfo({ ...shopInfo, phone: e.target.value })}
              placeholder="Phone No. (Optional)"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white outline-none"
            />
            <div className="flex gap-1.5">
              <input
                type="text"
                value={shopInfo.gstNo}
                onChange={(e) => setShopInfo({ ...shopInfo, gstNo: e.target.value })}
                placeholder="GST No. (Optional)"
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white outline-none font-mono"
              />
              <button type="submit" className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold">
                Save
              </button>
            </div>
          </form>
        )}

        {/* Live Bill Preview Area */}
        <div className="p-5 overflow-y-auto flex-1 bg-slate-100/80 flex justify-center">
          {isThermal ? (
            /* Bijli-Bill / POS Thermal Roll Receipt Live Preview */
            <div className={`bg-white border border-slate-300 shadow-md p-4 font-mono text-slate-900 h-fit ${
              reportSize === '58mm' ? 'w-[250px] text-[10px]' : 'w-[330px] text-[11px]'
            }`}>
              <div className="text-center font-bold text-xs">TAX INVOICE / RECEIPT</div>
              <div className="text-center font-extrabold uppercase mt-0.5">{shopInfo.shopName}</div>
              {shopInfo.address && <div className="text-center text-[10px]">{shopInfo.address}</div>}
              {shopInfo.phone && <div className="text-center text-[10px]">PH: {shopInfo.phone}</div>}
              {shopInfo.gstNo && <div className="text-center text-[10px]">GST: {shopInfo.gstNo}</div>}

              <div className="border-t border-dashed border-slate-500 my-2" />

              <div className="flex justify-between">
                <span>Bill: {billNo}</span>
                <span>{billDate}</span>
              </div>
              <div className="truncate">School: {student.school_name || '-'}</div>
              <div className="font-bold">{classTitle} (Sec {student.section || 'A'})</div>
              <div>Student: {student.student_name}</div>
              <div>ID: {student.student_id}</div>

              <div className="border-t border-dashed border-slate-500 my-2" />

              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-dashed border-slate-500">
                    <th className="py-1 w-6">#</th>
                    <th className="py-1">ITEM</th>
                    <th className="py-1 text-center w-6">Q</th>
                    <th className="py-1 text-right w-14">AMT</th>
                  </tr>
                </thead>
                <tbody>
                  {orderedRows.length === 0 ? (
                    <tr>
                      <td colSpan="4" className="py-4 text-center text-slate-400">No items issued</td>
                    </tr>
                  ) : (
                    orderedRows.map((row, idx) => {
                      if (row.isSubtotalRow) {
                        return (
                          <tr key={`sub-${idx}`} className="border-y border-dashed border-slate-500 font-bold bg-slate-50">
                            <td className="py-1" />
                            <td className="py-1">{row.label}</td>
                            <td className="py-1" />
                            <td className="py-1 text-right">{row.amount.toFixed(2)}</td>
                          </tr>
                        );
                      }
                      const qty = Math.max(1, parseInt(row.qty) || 1);
                      const price = parseFloat(row.price) || 0;
                      const amount = parseFloat(row.subtotal) || (price * qty);
                      return (
                        <tr key={`t-${row.code || idx}-${idx}`}>
                          <td className="py-1 align-top">{row.sl}.</td>
                          <td className="py-1 pr-1">
                            <div>{row.name}</div>
                            <div className="text-[9px] text-slate-500">@{price.toFixed(2)}</div>
                          </td>
                          <td className="py-1 text-center align-top">{qty}</td>
                          <td className="py-1 text-right align-top">{amount.toFixed(2)}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>

              <div className="border-t border-dashed border-slate-500 my-2" />

              <div className="space-y-0.5">
                <div className="flex justify-between font-extrabold text-xs">
                  <span>GRAND TOTAL</span>
                  <span>₹{grandTotal.toFixed(2)}</span>
                </div>
                {concession > 0 && (
                  <div className="flex justify-between">
                    <span>CONCESSION</span>
                    <span>-₹{concession.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold">
                  <span>NET PAYABLE</span>
                  <span>₹{netPayable.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>PAID</span>
                  <span>₹{paidAmount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between font-extrabold">
                  <span>DUE BALANCE</span>
                  <span>₹{dueAmount.toFixed(2)}</span>
                </div>
              </div>

              <div className="border-t border-dashed border-slate-500 my-2" />
              <div className="text-center font-bold">STATUS: {paymentStatus}</div>
              {student.remarks && <div className="text-center text-[10px] mt-0.5">Note: {student.remarks}</div>}
              <div className="text-center mt-2 text-[10px]">** Thank You **</div>
            </div>
          ) : (
            /* A4 Standard Tax Invoice Sheet Live Preview */
            <div className="bg-white border border-slate-300 shadow-md p-6 w-full text-slate-900 text-xs h-fit">
              <div className="text-center font-bold text-xs tracking-wider mb-1">TAX INVOICE</div>
              <div className="text-lg font-extrabold uppercase tracking-tight">{shopInfo.shopName}</div>
              {shopInfo.address && <div className="text-[11px] font-semibold text-slate-700">{shopInfo.address}</div>}
              <div className="flex flex-wrap justify-between gap-2 text-[11px] font-semibold text-slate-700 mt-1">
                <span>{shopInfo.phone ? `PHONE NO. ${shopInfo.phone}` : `BILL NO: ${billNo}`}</span>
                <span>{shopInfo.gstNo ? `GST: ${shopInfo.gstNo}` : `DATE: ${billDate}`}</span>
              </div>

              <div className="flex flex-wrap items-end justify-between gap-3 my-3">
                <div className="text-xl font-extrabold text-slate-900">{classTitle}</div>
                <div className="text-[11px] text-slate-700 sm:text-right space-y-0.5">
                  <div><strong>Student:</strong> {student.student_name} (<span className="font-mono">{student.student_id}</span>)</div>
                  <div><strong>School:</strong> {student.school_name || '-'} &bull; Sec {student.section || 'A'}</div>
                  <div><strong>Bill:</strong> {billNo} &bull; <strong>Date:</strong> {billDate}</div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse border border-slate-800 text-xs">
                  <thead>
                    <tr className="bg-slate-50">
                      <th className="border border-slate-800 py-1.5 px-2 text-center w-14">SL.NO.</th>
                      <th className="border border-slate-800 py-1.5 px-2 text-left">PARTICULARS</th>
                      <th className="border border-slate-800 py-1.5 px-2 text-right w-20">Price</th>
                      <th className="border border-slate-800 py-1.5 px-2 text-center w-14">QTY</th>
                      <th className="border border-slate-800 py-1.5 px-2 text-center w-16">GST</th>
                      <th className="border border-slate-800 py-1.5 px-2 text-right w-24">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orderedRows.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="border border-slate-800 py-6 text-center text-slate-400">
                          No books or items marked purchased yet.
                        </td>
                      </tr>
                    ) : (
                      orderedRows.map((row, idx) => {
                        if (row.isSubtotalRow) {
                          return (
                            <tr key={`a4-sub-${idx}`} className="bg-slate-50 font-bold">
                              <td className="border border-slate-800 py-1 px-2" />
                              <td className="border border-slate-800 py-1 px-2 text-center">{row.label}</td>
                              <td className="border border-slate-800 py-1 px-2" />
                              <td className="border border-slate-800 py-1 px-2" />
                              <td className="border border-slate-800 py-1 px-2" />
                              <td className="border border-slate-800 py-1 px-2 text-right font-mono">{row.amount.toFixed(2)}</td>
                            </tr>
                          );
                        }
                        const qty = Math.max(1, parseInt(row.qty) || 1);
                        const price = parseFloat(row.price) || 0;
                        const amount = parseFloat(row.subtotal) || (price * qty);
                        const gst = row.gst_rate || row.gst || '';
                        return (
                          <tr key={`a4-${row.code || idx}-${idx}`}>
                            <td className="border border-slate-800 py-1 px-2 text-center">{row.sl}</td>
                            <td className="border border-slate-800 py-1 px-2">{row.name}</td>
                            <td className="border border-slate-800 py-1 px-2 text-right font-mono">{price.toFixed(2)}</td>
                            <td className="border border-slate-800 py-1 px-2 text-center">{qty}</td>
                            <td className="border border-slate-800 py-1 px-2 text-center">{gst}</td>
                            <td className="border border-slate-800 py-1 px-2 text-right font-mono">{amount.toFixed(2)}</td>
                          </tr>
                        );
                      })
                    )}
                    <tr className="font-extrabold text-sm bg-slate-50">
                      <td className="border border-slate-800 py-1.5 px-2" />
                      <td className="border border-slate-800 py-1.5 px-2 text-center">Grand Total</td>
                      <td className="border border-slate-800 py-1.5 px-2" />
                      <td className="border border-slate-800 py-1.5 px-2" />
                      <td className="border border-slate-800 py-1.5 px-2" />
                      <td className="border border-slate-800 py-1.5 px-2 text-right font-mono">{grandTotal.toFixed(2)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex flex-wrap justify-between items-start gap-4 text-xs">
                <div className="space-y-0.5 text-slate-600">
                  {student.father_name && <div><strong>Father:</strong> {student.father_name}</div>}
                  {student.remarks && <div><strong>Remarks:</strong> {student.remarks}</div>}
                  <div><strong>Payment Status:</strong> <span className="font-bold text-slate-900">{paymentStatus}</span></div>
                </div>
                <div className="border border-slate-800 px-3 py-2 min-w-[230px] space-y-1 text-xs">
                  {concession > 0 && (
                    <div className="flex justify-between text-amber-800">
                      <span>Concession{student.concession_reason ? ` (${student.concession_reason})` : ''}:</span>
                      <span className="font-mono font-bold">-{concession.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold">
                    <span>Net Payable:</span>
                    <span className="font-mono">₹{netPayable.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Paid Amount:</span>
                    <span className="font-mono">₹{paidAmount.toFixed(2)}</span>
                  </div>
                  <div className={`flex justify-between font-extrabold ${dueAmount > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                    <span>Due Balance:</span>
                    <span className="font-mono">₹{dueAmount.toFixed(2)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500">
            Active Report Size: <strong className="text-slate-800">{REPORT_SIZES.find((s) => s.id === reportSize)?.label}</strong>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition"
            >
              <Printer className="w-4 h-4" />
              <span>Print ({reportSize})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
