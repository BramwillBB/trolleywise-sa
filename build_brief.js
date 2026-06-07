const fs = require("fs");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  AlignmentType, HeadingLevel, BorderStyle, WidthType, ShadingType, LevelFormat
} = require("docx");

const ACCENT = "1B7A43";   // SA green
const GOLD = "F2A900";     // SA gold
const DARK = "1A1A1A";
const GREY = "555555";

const CW = 11906 - 2 * 1008; // A4 width minus 0.7" margins = 9890 DXA

const border = { style: BorderStyle.SINGLE, size: 1, color: "DDDDDD" };
const borders = { top: border, bottom: border, left: border, right: border };

// ---- Reusable builders ----
const h2 = (text) =>
  new Paragraph({
    spacing: { before: 160, after: 60 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: ACCENT, space: 1 } },
    children: [new TextRun({ text, bold: true, size: 20, color: ACCENT, font: "Arial" })],
  });

const body = (runs, opts = {}) =>
  new Paragraph({
    spacing: { after: opts.after ?? 40 },
    children: Array.isArray(runs) ? runs : [new TextRun({ text: runs, size: 18, color: DARK })],
  });

const bullet = (label, text) =>
  new Paragraph({
    numbering: { reference: "feat", level: 0 },
    spacing: { after: 20 },
    children: [
      new TextRun({ text: label + " ", bold: true, size: 17, color: DARK }),
      new TextRun({ text, size: 17, color: GREY }),
    ],
  });

// ---- Tech stack table ----
const techRows = [
  ["Mobile app", "React Native (Expo) + TypeScript", "Android-first cross-platform; OTA updates"],
  ["On-device scan / OCR", "Google ML Kit (barcode + text)", "Fast, offline barcode & price-ticket capture"],
  ["Offline & sync", "WatermelonDB (SQLite) sync engine", "Works in-store with no signal; data-light"],
  ["Backend API", "NestJS (Node.js / TypeScript), REST + GraphQL", "Typed, modular, scalable services"],
  ["AI / intelligence", "Anthropic Claude API + pgvector", "List parsing, replenishment, basket insights, product matching"],
  ["Primary database", "PostgreSQL 16 + PostGIS", "Relational core; geo & per-branch aisle maps"],
  ["Cache / jobs", "Redis + BullMQ", "Price lookups, prediction & OCR queues"],
  ["Storage / Auth", "AWS S3  |  Supabase Auth (OTP + social)", "Receipt images; passwordless sign-in"],
  ["Cloud / hosting", "AWS af-south-1 (Cape Town)", "POPIA data residency + low SA latency"],
  ["DevOps / analytics", "Docker, Terraform, GitHub Actions, PostHog", "Reproducible infra, CI/CD, product analytics"],
  ["Key integrations", "EskomSePush API, retailer loyalty barcodes", "Load-shedding awareness; Smart Shopper / WRewards / Xtra Savings"],
];

const techTable = new Table({
  width: { size: CW, type: WidthType.DXA },
  columnWidths: [2100, 3650, 4140],
  rows: [
    new TableRow({
      tableHeader: true,
      children: ["Layer", "Technology", "Why"].map((t, i) =>
        new TableCell({
          borders,
          width: { size: [2100, 3650, 4140][i], type: WidthType.DXA },
          shading: { fill: ACCENT, type: ShadingType.CLEAR },
          margins: { top: 50, bottom: 50, left: 110, right: 110 },
          children: [new Paragraph({ children: [new TextRun({ text: t, bold: true, size: 16, color: "FFFFFF" })] })],
        })
      ),
    }),
    ...techRows.map((r, ri) =>
      new TableRow({
        children: r.map((c, i) =>
          new TableCell({
            borders,
            width: { size: [2100, 3650, 4140][i], type: WidthType.DXA },
            shading: { fill: ri % 2 ? "F4F7F4" : "FFFFFF", type: ShadingType.CLEAR },
            margins: { top: 40, bottom: 40, left: 110, right: 110 },
            children: [new Paragraph({ children: [new TextRun({ text: c, bold: i === 0, size: 15, color: i === 0 ? DARK : GREY })] })],
          })
        ),
      })
    ),
  ],
});

const doc = new Document({
  numbering: {
    config: [
      { reference: "feat", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 260, hanging: 180 } } } }] },
    ],
  },
  styles: { default: { document: { run: { font: "Arial", size: 18, color: DARK } } } },
  sections: [
    {
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1008, right: 1008, bottom: 864, left: 1008 },
        },
      },
      children: [
        // Title block
        new Paragraph({
          spacing: { after: 0 },
          children: [
            new TextRun({ text: "TrolleyWise", bold: true, size: 40, color: ACCENT, font: "Arial" }),
            new TextRun({ text: " SA", bold: true, size: 40, color: GOLD, font: "Arial" }),
          ],
        }),
        new Paragraph({
          spacing: { after: 100 },
          children: [new TextRun({ text: "AI-powered grocery shopping, built for South Africa.   |   Product Brief v1.0", italics: true, size: 18, color: GREY })],
        }),

        // Overview
        h2("Overview"),
        body("TrolleyWise turns the weekly fridge list into an intelligent, store-aware shopping run. Households capture items by photographing the fridge note, scanning a barcode, or snapping a shelf price ticket. The app learns repetitive weekly buys, predicts when items run out, routes the user through the chosen store by aisle, and tracks every item's price across South African retailers — so each shop is faster, cheaper and less stressful."),

        // Problem / Opportunity (two-col table for density)
        new Table({
          width: { size: CW, type: WidthType.DXA },
          columnWidths: [4945, 4945],
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  borders: { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE } },
                  width: { size: 4945, type: WidthType.DXA },
                  margins: { top: 40, bottom: 40, left: 0, right: 120 },
                  children: [
                    new Paragraph({ spacing: { after: 30 }, children: [new TextRun({ text: "Problem", bold: true, size: 18, color: ACCENT })] }),
                    body("Paper lists get forgotten, in-store backtracking wastes time, and prices swing wildly between Shoprite, Checkers, Pick n Pay, Woolworths and SPAR with no easy way to compare. Global apps ignore SA realities — data costs, load shedding, loyalty programmes and month-end crowds."),
                  ],
                }),
                new TableCell({
                  borders: { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE } },
                  width: { size: 4945, type: WidthType.DXA },
                  margins: { top: 40, bottom: 40, left: 120, right: 0 },
                  children: [
                    new Paragraph({ spacing: { after: 30 }, children: [new TextRun({ text: "Target market", bold: true, size: 18, color: ACCENT })] }),
                    body("South African family households doing a weekly Saturday/Sunday shop, with weekday top-ups. Launch in metro Western Cape & Gauteng, then national. Secondary: stokvel & bulk-buy groups."),
                  ],
                }),
              ],
            }),
          ],
        }),

        // Key features
        h2("Key features"),
        bullet("Fridge-list capture.", "Photograph the handwritten list (OCR), scan barcodes, or add by voice — a shared household list syncs in real time."),
        bullet("Store-layout routing.", "Re-orders the list to the walking path of the specific branch; crowd-sourced aisle maps improve over time."),
        bullet("Smart replenishment.", "AI learns each item's cadence and auto-drafts the weekly list for one-tap approval; separates weekday top-ups from the big shop."),
        bullet("Price intelligence.", "Per-item price history and full-basket comparison across stores; prices added by ticket scan, receipt scan, or manual entry."),
        bullet("SA-native extras.", "Loyalty-card vault, weekly specials ingestion, load-shedding-aware timing, offline-first operation, and a multilingual UI."),

        // Tech stack
        h2("Technology stack"),
        techTable,

        // Footer line: data + monetisation
        new Paragraph({
          spacing: { before: 120, after: 0 },
          children: [
            new TextRun({ text: "Data & compliance: ", bold: true, size: 16, color: ACCENT }),
            new TextRun({ text: "POPIA-aligned, data hosted in af-south-1; community-scanned prices form a proprietary SA pricing dataset (the moat).   ", size: 16, color: GREY }),
            new TextRun({ text: "Monetisation: ", bold: true, size: 16, color: ACCENT }),
            new TextRun({ text: "freemium (premium price-history & multi-store compare), affiliate delivery hand-off (Sixty60 / ASAP / Dash), retailer insights.", size: 16, color: GREY }),
          ],
        }),
      ],
    },
  ],
});

Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync("TrolleyWise-SA-Product-Brief.docx", buf);
  console.log("written");
});
