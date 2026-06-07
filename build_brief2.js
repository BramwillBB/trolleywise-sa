const fs = require("fs");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  AlignmentType, BorderStyle, WidthType, ShadingType, LevelFormat, PageBreak
} = require("docx");

const ACCENT = "1B7A43";   // SA green
const GOLD = "F2A900";     // SA gold
const DARK = "1A1A1A";
const GREY = "555555";

const CW = 11906 - 2 * 1008; // A4 width minus 0.7" margins = 9890 DXA

const border = { style: BorderStyle.SINGLE, size: 1, color: "DDDDDD" };
const borders = { top: border, bottom: border, left: border, right: border };
const noBorders = { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE } };

// ---- Reusable builders ----
const h2 = (text) =>
  new Paragraph({
    spacing: { before: 150, after: 60 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: ACCENT, space: 1 } },
    children: [new TextRun({ text, bold: true, size: 20, color: ACCENT, font: "Arial" })],
  });

const body = (text, opts = {}) =>
  new Paragraph({
    spacing: { after: opts.after ?? 40 },
    children: [new TextRun({ text, size: opts.size ?? 18, color: opts.color ?? DARK })],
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

// Generic table builder: headers[], rows[][], widths[]
function makeTable(headers, rows, widths, opts = {}) {
  const hsize = opts.headerSize ?? 16;
  const csize = opts.cellSize ?? 15;
  return new Table({
    width: { size: CW, type: WidthType.DXA },
    columnWidths: widths,
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map((t, i) =>
          new TableCell({
            borders, width: { size: widths[i], type: WidthType.DXA },
            shading: { fill: ACCENT, type: ShadingType.CLEAR },
            margins: { top: 45, bottom: 45, left: 100, right: 100 },
            children: [new Paragraph({ children: [new TextRun({ text: t, bold: true, size: hsize, color: "FFFFFF" })] })],
          })
        ),
      }),
      ...rows.map((r, ri) =>
        new TableRow({
          children: r.map((c, i) =>
            new TableCell({
              borders, width: { size: widths[i], type: WidthType.DXA },
              shading: { fill: ri % 2 ? "F4F7F4" : "FFFFFF", type: ShadingType.CLEAR },
              margins: { top: 40, bottom: 40, left: 100, right: 100 },
              children: [new Paragraph({ children: [new TextRun({ text: c, bold: i === 0 && !opts.plainFirst, size: csize, color: i === 0 && !opts.plainFirst ? DARK : GREY })] })],
            })
          ),
        })
      ),
    ],
  });
}

// ---- PAGE 1 content ----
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

const problemTargetTable = new Table({
  width: { size: CW, type: WidthType.DXA },
  columnWidths: [4945, 4945],
  rows: [
    new TableRow({
      children: [
        new TableCell({
          borders: noBorders, width: { size: 4945, type: WidthType.DXA }, margins: { top: 40, bottom: 40, left: 0, right: 120 },
          children: [
            new Paragraph({ spacing: { after: 30 }, children: [new TextRun({ text: "Problem", bold: true, size: 18, color: ACCENT })] }),
            body("Paper lists get forgotten, in-store backtracking wastes time, and prices swing wildly between Shoprite, Checkers, Pick n Pay, Woolworths and SPAR with no easy way to compare. Global apps ignore SA realities — data costs, load shedding, loyalty programmes and month-end crowds."),
          ],
        }),
        new TableCell({
          borders: noBorders, width: { size: 4945, type: WidthType.DXA }, margins: { top: 40, bottom: 40, left: 120, right: 0 },
          children: [
            new Paragraph({ spacing: { after: 30 }, children: [new TextRun({ text: "Target market", bold: true, size: 18, color: ACCENT })] }),
            body("South African family households doing a weekly Saturday/Sunday shop, with weekday top-ups. Launch in metro Western Cape & Gauteng, then national. Secondary: stokvel & bulk-buy groups."),
          ],
        }),
      ],
    }),
  ],
});

const page1 = [
  new Paragraph({
    spacing: { after: 0 },
    children: [
      new TextRun({ text: "TrolleyWise", bold: true, size: 40, color: ACCENT, font: "Arial" }),
      new TextRun({ text: " SA", bold: true, size: 40, color: GOLD, font: "Arial" }),
    ],
  }),
  new Paragraph({
    spacing: { after: 100 },
    children: [new TextRun({ text: "AI-powered grocery shopping, built for South Africa.   |   Product Brief v1.1", italics: true, size: 18, color: GREY })],
  }),
  h2("Overview"),
  body("TrolleyWise turns the weekly fridge list into an intelligent, store-aware shopping run. Households capture items by photographing the fridge note, scanning a barcode, or snapping a shelf price ticket. The app learns repetitive weekly buys, predicts when items run out, routes the user through the chosen store by aisle, and tracks every item's price across South African retailers — so each shop is faster, cheaper and less stressful."),
  problemTargetTable,
  h2("Key features"),
  bullet("Fridge-list capture.", "Photograph the handwritten list (OCR), scan barcodes, or add by voice — a shared household list syncs in real time."),
  bullet("Store-layout routing.", "Re-orders the list to the walking path of the specific branch; crowd-sourced aisle maps improve over time."),
  bullet("Smart replenishment.", "AI learns each item's cadence and auto-drafts the weekly list for one-tap approval; separates weekday top-ups from the big shop."),
  bullet("Price intelligence.", "Per-item price history and full-basket comparison across stores; prices added by ticket scan, receipt scan, or manual entry."),
  bullet("SA-native extras.", "Loyalty-card vault, weekly specials ingestion, load-shedding-aware timing, offline-first operation, and a multilingual UI."),
  h2("Technology stack"),
  makeTable(["Layer", "Technology", "Why"], techRows, [2100, 3650, 4140]),
  new Paragraph({
    spacing: { before: 120, after: 0 },
    children: [
      new TextRun({ text: "Data & compliance: ", bold: true, size: 16, color: ACCENT }),
      new TextRun({ text: "POPIA-aligned, data hosted in af-south-1; community-scanned prices form a proprietary SA pricing dataset (the moat).   ", size: 16, color: GREY }),
      new TextRun({ text: "Monetisation: ", bold: true, size: 16, color: ACCENT }),
      new TextRun({ text: "freemium (premium price-history & multi-store compare), affiliate delivery hand-off (Sixty60 / ASAP / Dash), retailer insights.", size: 16, color: GREY }),
    ],
  }),
];

// ---- PAGE 2 content ----
const roadmapRows = [
  ["Phase 0", "Wks 1–3", "Discovery, UX research, branch-layout data model, wireframes & brand identity.", "Validated design + product backlog"],
  ["Phase 1 (MVP)", "Wks 4–16", "Accounts & shared household list; add by manual / barcode / price-ticket scan; store picker; basic aisle ordering; manual + scanned price capture; item price history.", "Usable weekly-shop app — closed beta (Western Cape)"],
  ["Phase 2", "Wks 17–24", "Claude fridge-photo list parsing; replenishment prediction; full-basket price comparison; receipt-scan auto price update.", "“Intelligent” differentiators live"],
  ["Phase 3", "Wks 25–32", "Loyalty-card vault; weekly specials ingestion; load-shedding-aware timing; offline-first hardening; multilingual UI.", "Public launch in 2 metros"],
  ["Phase 4", "Wks 33–44", "Delivery hand-off (Sixty60 / ASAP / Dash affiliate); premium tier; retailer insights dashboard; national rollout.", "Revenue + scale"],
];

const buildRows = [
  ["Product / project lead", "75,000", "4", "300,000"],
  ["UX / UI designer", "55,000", "3", "165,000"],
  ["Mobile engineers (×2)", "140,000", "3.5", "490,000"],
  ["Backend engineer", "75,000", "3.5", "262,500"],
  ["QA (part-time)", "35,000", "2", "70,000"],
  ["Tooling & cloud during build", "15,000", "4", "60,000"],
];
const buildSubtotal = "1,347,500";
const buildContingency = "202,000";
const buildTotal = "≈ R1.55m  (~$84k)";

const opexRows = [
  ["AWS af-south-1 (compute, RDS Postgres, S3)", "R4,000", "R18,000"],
  ["Anthropic Claude API (parsing & insights)", "R2,500", "R12,000"],
  ["Supabase Auth", "R0–500", "R2,500"],
  ["Maps / geo services", "R500", "R3,000"],
  ["PostHog + EskomSePush API", "incl. / free", "R2,500"],
  ["App-store fees (Apple + Google)", "R130", "R130"],
  ["Total / month", "≈ R8,000", "≈ R38,000"],
];

const page2 = [
  new Paragraph({ pageBreakBefore: true, spacing: { after: 0 }, children: [new TextRun({ text: "Build Plan & Budget", bold: true, size: 30, color: ACCENT, font: "Arial" })] }),
  new Paragraph({ spacing: { after: 80 }, children: [new TextRun({ text: "Indicative; based on a lean South African team. All figures in ZAR (≈ R18.5/$).", italics: true, size: 16, color: GREY })] }),

  h2("MVP roadmap"),
  makeTable(["Phase", "Timeline", "Scope", "Outcome"], roadmapRows, [1250, 1250, 5290, 2100], { cellSize: 15 }),
  body("MVP = Phases 0–1 (≈ 4 months) delivers a shippable closed beta. Full v1 (through Phase 3, ≈ 8 months) adds the AI layer and SA-native features for public launch.", { size: 16, color: GREY, after: 20 }),

  h2("Cost estimate — MVP build (≈ 4 months)"),
  makeTable(["Role / item", "Monthly (R)", "Months", "Cost (R)"], buildRows, [4090, 1800, 1300, 2700], { plainFirst: false }),
  new Paragraph({
    spacing: { before: 50, after: 0 },
    children: [
      new TextRun({ text: "Subtotal R" + buildSubtotal + "   +  15% contingency R" + buildContingency + "   =   ", size: 17, color: DARK }),
      new TextRun({ text: "MVP total " + buildTotal, bold: true, size: 18, color: ACCENT }),
    ],
  }),
  body("Full v1 (Phases 2–3) adds an AI/ML engineer and continued team — roughly a further R1.4–1.6m, for a v1 total of ≈ R3.0–3.2m. An agency build would typically run 1.5–2× these figures.", { size: 16, color: GREY }),

  h2("Running cost (opex) at scale"),
  makeTable(["Service", "Beta (<1k users)", "Launch (≈10k users)"], opexRows, [4490, 2700, 2700]),
  new Paragraph({ spacing: { before: 50, after: 30 }, children: [new TextRun({ text: "Once-off: Apple Developer ~R1,850/yr, Google Play ~R475 (single fee). On-device ML Kit and FCM push are free.", size: 15, color: GREY })] }),

  h2("Key assumptions & success metrics"),
  new Table({
    width: { size: CW, type: WidthType.DXA },
    columnWidths: [4945, 4945],
    rows: [new TableRow({ children: [
      new TableCell({ borders: noBorders, width: { size: 4945, type: WidthType.DXA }, margins: { top: 30, bottom: 30, left: 0, right: 120 }, children: [
        new Paragraph({ spacing: { after: 20 }, children: [new TextRun({ text: "Assumptions", bold: true, size: 16, color: ACCENT })] }),
        bullet("Crowd-sourced data.", "Aisle maps and prices come from users; gamified scanning drives early density."),
        bullet("No retailer API.", "MVP needs no retailer partnership; integrations are additive later."),
        bullet("Android-first.", "Reflects SA device share; iOS follows from the same codebase."),
      ]}),
      new TableCell({ borders: noBorders, width: { size: 4945, type: WidthType.DXA }, margins: { top: 30, bottom: 30, left: 120, right: 0 }, children: [
        new Paragraph({ spacing: { after: 20 }, children: [new TextRun({ text: "Success metrics (12 mo.)", bold: true, size: 16, color: ACCENT })] }),
        bullet("Adoption.", "25k installs, 8k weekly-active households."),
        bullet("Engagement.", "60%+ of shops started from an app list; 3+ price scans / user / week."),
        bullet("Value.", "Avg. R150+ saved per basket via store comparison."),
      ]}),
    ]})],
  }),
];

const doc = new Document({
  numbering: { config: [{ reference: "feat", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 260, hanging: 180 } } } }] }] },
  styles: { default: { document: { run: { font: "Arial", size: 18, color: DARK } } } },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1008, right: 1008, bottom: 864, left: 1008 } } },
    children: [...page1, ...page2],
  }],
});

Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync("TrolleyWise-SA-Product-Brief-2page.docx", buf);
  console.log("written");
});
