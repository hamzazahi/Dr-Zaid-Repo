// Shared letterhead for every PDF the clinic hands out.
//
// Built around the clinic's own logo on a white ground, the way a printed
// letterhead works: the mark and wordmark carry the branding, the type stays
// quiet, and a thin rule in the logo's teal separates the head from the
// content. A white head also costs far less to print than a full-bleed band.
//
// Every document - invoice, statement, patient record, report - goes through
// here, so they look like they came from one clinic.

// Taken from the logo itself.
const NAVY = [21, 55, 94];
const TEAL = [14, 138, 154];
const GOLD = [217, 164, 65];
const GREY = [110, 122, 134];

// JPEG rather than PNG: jsPDF embeds JPEG natively and reliably, while an
// indexed-colour PNG can fail inside addImage. The logo sits on white, so
// there is no transparency to lose.
const LOGO_SRC = '/clinic-logo.jpg';

// The logo is fetched once and kept as a data URI, which is what jsPDF needs.
// If it cannot be loaded the letterhead falls back to type alone rather than
// failing to produce the document.
let logoPromise = null;

export const loadClinicLogo = () => {
  if (!logoPromise) {
    logoPromise = fetch(LOGO_SRC)
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(`logo ${res.status}`))))
      .then((blob) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      }))
      .catch((e) => {
        console.error('Clinic logo could not be loaded for the PDF:', e.message);
        return null;
      });
  }
  return logoPromise;
};

// Draw the header and return the Y coordinate to carry on from.
//
// `title` is the document's name ("STATEMENT OF ACCOUNT"), `subtitle` an
// optional line under it (a date range, say).
export const drawLetterhead = (doc, clinic, title, subtitle, logo) => {
  const pageW = doc.internal.pageSize.getWidth();
  const left = 40;
  const right = pageW - 40;
  const branch = clinic?.name || '';

  // The mark is the artwork; the clinic's name is set as live text so it stays
  // sharp at any size instead of shrinking into an unreadable raster.
  let textX = left;
  if (logo) {
    const size = 56;
    try {
      doc.addImage(logo, 'JPEG', left, 26, size, size, undefined, 'FAST');
      textX = left + size + 14;
    } catch {
      textX = left; // a bad image must not cost the clinic the document
    }
  }

  doc.setTextColor(...NAVY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Dr. Zaid Dental Care', textX, 48);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...TEAL);
  doc.text('Implant & Aesthetics Clinic', textX, 62);

  const contact = [branch, clinic?.address, clinic?.phone].filter(Boolean).join('   ·   ');
  if (contact) {
    doc.setFontSize(8);
    doc.setTextColor(...GREY);
    doc.text(contact, textX, 76);
  }

  if (title) {
    doc.setTextColor(...NAVY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(title, right, subtitle ? 48 : 54, { align: 'right' });
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...GREY);
      doc.text(subtitle, right, 64, { align: 'right' });
    }
  }

  // Accent rule: teal with a short gold lead-in, picked from the logo.
  const ruleY = 96;
  doc.setFillColor(...GOLD);
  doc.rect(left, ruleY, 46, 2.5, 'F');
  doc.setFillColor(...TEAL);
  doc.rect(left + 46, ruleY, right - left - 46, 2.5, 'F');

  doc.setTextColor(60, 60, 60);
  return ruleY + 2.5;
};

// A footer line on every page, numbered once the document is complete.
export const drawFooters = (doc, clinicName, note) => {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const pages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(40, pageH - 40, pageW - 40, pageH - 40);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...GREY);
    doc.text([clinicName, note].filter(Boolean).join('   ·   '), 40, pageH - 26);
    if (pages > 1) {
      doc.text(`Page ${i} of ${pages}`, pageW - 40, pageH - 26, { align: 'right' });
    }
  }
};

export const BRAND_NAVY = NAVY;
export const BRAND_TEAL = TEAL;
