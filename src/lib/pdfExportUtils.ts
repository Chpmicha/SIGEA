import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  COMPANIES,
  INDICATORS,
  MONTHS_PT,
  SECTIONS,
  computeFaunaIntakeStats,
  computeP3SphereStats,
  formatIndicatorValue,
  type OperationalUnitInfo,
} from '../constants/bpma';
import type { AggregatedRow } from './exportUtils';
import type {
  CompanyId,
  IndicatorKey,
  IndicatorSection,
  MonthlyReport,
  OperationalUnitId,
  UserProfile,
} from '../types/bpma';

type RGB = [number, number, number];

const EMERALD_DARK: RGB = [6, 95, 70];
const EMERALD_MAIN: RGB = [21, 128, 61];
const EMERALD_LIGHT: RGB = [16, 185, 129];
const EMERALD_TINT: RGB = [236, 253, 245];
const AMBER_MAIN: RGB = [245, 158, 11];
const AMBER_DARK: RGB = [180, 83, 9];
const SLATE_900: RGB = [15, 23, 42];
const SLATE_700: RGB = [51, 65, 85];
const SLATE_600: RGB = [71, 85, 105];
const SLATE_500: RGB = [100, 116, 139];
const SLATE_400: RGB = [148, 163, 184];
const SLATE_300: RGB = [203, 213, 225];
const SLATE_200: RGB = [226, 232, 240];
const SLATE_100: RGB = [241, 245, 249];
const SLATE_50: RGB = [248, 250, 252];
const WHITE: RGB = [255, 255, 255];

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function pct(part: number, total: number): string {
  if (total <= 0) return '0,0%';
  return `${((part / total) * 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}

function ratio(num: number, den: number): string {
  if (den <= 0) return '0,0';
  return (num / den).toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function getLastY(doc: jsPDF, fallback: number): number {
  const internal = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return internal.lastAutoTable?.finalY ?? fallback;
}

function formatCompactAxisVal(val: number, isDecimal: boolean): string {
  if (isDecimal) {
    return val.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }
  const rounded = Math.round(val);
  if (rounded >= 10000) return `${(rounded / 1000).toFixed(0)}k`;
  return rounded.toLocaleString('pt-BR');
}

function drawSectionBanner(
  doc: jsPDF,
  marginX: number,
  y: number,
  contentW: number,
  opts: { title: string; subtitle: string; rightMetric?: string },
): number {
  const h = 12;
  doc.setFillColor(...SLATE_50);
  doc.setDrawColor(...SLATE_300);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, y, contentW, h, 1.5, 1.5, 'FD');

  // Left emerald accent bar
  doc.setFillColor(...EMERALD_DARK);
  doc.rect(marginX, y, 1.6, h, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...SLATE_900);
  doc.text(opts.title, marginX + 4.5, y + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_500);
  doc.text(opts.subtitle, marginX + 4.5, y + 9.5);

  if (opts.rightMetric) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...EMERALD_DARK);
    doc.text(opts.rightMetric, marginX + contentW - 4, y + 7.2, { align: 'right' });
  }

  return y + h + 3.5;
}

interface KpiCardItem {
  label: string;
  value: string;
  sub?: string;
  accent?: 'emerald' | 'amber' | 'slate';
}

function drawKpiCardsRow(
  doc: jsPDF,
  marginX: number,
  y: number,
  contentW: number,
  cards: KpiCardItem[],
): number {
  const gap = cards.length >= 7 ? 2.2 : 3;
  const count = cards.length;
  const cardW = (contentW - gap * (count - 1)) / count;
  const cardH = 19;
  const compact = count >= 7;

  cards.forEach((card, idx) => {
    const cx = marginX + idx * (cardW + gap);
    doc.setFillColor(...WHITE);
    doc.setDrawColor(...SLATE_200);
    doc.setLineWidth(0.25);
    doc.roundedRect(cx, y, cardW, cardH, 1.5, 1.5, 'FD');

    // Label
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(compact ? 6.4 : 7);
    doc.setTextColor(...SLATE_500);
    const labelText = doc.splitTextToSize(card.label, cardW - 4.5)[0] ?? card.label;
    doc.text(labelText, cx + 2.2, y + 4.8);

    // Value
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compact ? 11 : 12);
    if (card.accent === 'emerald') doc.setTextColor(...EMERALD_DARK);
    else if (card.accent === 'amber') doc.setTextColor(...AMBER_DARK);
    else doc.setTextColor(...SLATE_900);
    doc.text(card.value, cx + 2.2, y + 11.8);

    // Subtitle
    if (card.sub) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(compact ? 6.1 : 6.6);
      doc.setTextColor(...SLATE_500);
      const subText = doc.splitTextToSize(card.sub, cardW - 4.5)[0] ?? card.sub;
      doc.text(subText, cx + 2.2, y + 16.5);
    }
  });

  return y + cardH + 4;
}

function drawDualLineChartCard(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: {
    title: string;
    subtitle: string;
    seriesAName: string;
    seriesBName?: string;
    data: { short: string; a: number; b?: number }[];
    isDecimal?: boolean;
  },
): void {
  doc.setFillColor(...WHITE);
  doc.setDrawColor(...SLATE_200);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');

  // Title & subtitle
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...SLATE_900);
  const titleLine = doc.splitTextToSize(opts.title, w - 7)[0] ?? opts.title;
  doc.text(titleLine, x + 3.5, y + 5.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...SLATE_500);
  const subLine = doc.splitTextToSize(opts.subtitle, w - 7)[0] ?? opts.subtitle;
  doc.text(subLine, x + 3.5, y + 10);

  // Plot geometry
  const padLeft = 12;
  const padRight = 5;
  const plotX = x + padLeft;
  const plotY = y + 15;
  const plotW = w - padLeft - padRight;
  const plotH = h - 28;
  const baseY = plotY + plotH;

  const hasB = opts.data.some((d) => d.b !== undefined);
  const vals = opts.data.flatMap((d) => (d.b !== undefined ? [d.a, d.b] : [d.a]));
  const maxVal = Math.max(1, ...vals);

  const getX = (idx: number) => plotX + (idx / 11) * plotW;
  const getY = (val: number) => baseY - (val / maxVal) * plotH;

  // Area under Series A (drawn first with pale emerald triangles)
  doc.setFillColor(...EMERALD_TINT);
  for (let i = 0; i < opts.data.length - 1; i++) {
    const x0 = getX(i);
    const x1 = getX(i + 1);
    const y0 = getY(opts.data[i].a);
    const y1 = getY(opts.data[i + 1].a);
    doc.triangle(x0, baseY, x0, y0, x1, y1, 'F');
    doc.triangle(x0, baseY, x1, y1, x1, baseY, 'F');
  }

  // Horizontal Gridlines + Y-axis labels
  [0, 0.25, 0.5, 0.75, 1].forEach((step) => {
    const gy = baseY - step * plotH;
    const gVal = step * maxVal;
    doc.setDrawColor(...SLATE_200);
    doc.setLineWidth(0.2);
    if (step > 0) {
      doc.setLineDashPattern([1, 1], 0);
    } else {
      doc.setLineDashPattern([], 0);
    }
    doc.line(plotX, gy, plotX + plotW, gy);
    doc.setLineDashPattern([], 0);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(...SLATE_400);
    doc.text(formatCompactAxisVal(gVal, !!opts.isDecimal), plotX - 1.5, gy + 1.2, {
      align: 'right',
    });
  });

  // Series B dashed line
  if (hasB) {
    doc.setDrawColor(...SLATE_400);
    doc.setLineWidth(0.45);
    doc.setLineDashPattern([1.4, 1.1], 0);
    for (let i = 0; i < opts.data.length - 1; i++) {
      doc.line(
        getX(i),
        getY(opts.data[i].b ?? 0),
        getX(i + 1),
        getY(opts.data[i + 1].b ?? 0),
      );
    }
    doc.setLineDashPattern([], 0);
  }

  // Series A solid line
  doc.setDrawColor(...EMERALD_MAIN);
  doc.setLineWidth(0.65);
  for (let i = 0; i < opts.data.length - 1; i++) {
    doc.line(getX(i), getY(opts.data[i].a), getX(i + 1), getY(opts.data[i + 1].a));
  }

  // Points, month labels & value callouts
  opts.data.forEach((d, i) => {
    const cx = getX(i);
    const cyA = getY(d.a);

    if (hasB) {
      const cyB = getY(d.b ?? 0);
      doc.setFillColor(...SLATE_400);
      doc.circle(cx, cyB, 0.7, 'F');
    }

    doc.setFillColor(...WHITE);
    doc.circle(cx, cyA, 1.15, 'F');
    doc.setFillColor(...EMERALD_MAIN);
    doc.circle(cx, cyA, 0.85, 'F');

    if (d.a > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.8);
      doc.setTextColor(...EMERALD_DARK);
      const labelY = Math.max(plotY + 2, cyA - 1.8);
      doc.text(formatCompactAxisVal(d.a, !!opts.isDecimal), cx, labelY, { align: 'center' });
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...SLATE_500);
    doc.text(d.short, cx, baseY + 4.2, { align: 'center' });
  });

  // Legend divider & legend items
  const legendY = y + h - 4;
  doc.setDrawColor(...SLATE_100);
  doc.setLineWidth(0.2);
  doc.line(x + 3.5, legendY - 3.5, x + w - 3.5, legendY - 3.5);

  doc.setDrawColor(...EMERALD_MAIN);
  doc.setLineWidth(0.7);
  doc.line(x + 4, legendY - 0.8, x + 8, legendY - 0.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...SLATE_600);
  doc.text(opts.seriesAName, x + 9.5, legendY);

  if (hasB && opts.seriesBName) {
    const bOffset = x + 16 + doc.getTextWidth(opts.seriesAName);
    doc.setDrawColor(...SLATE_400);
    doc.setLineWidth(0.5);
    doc.setLineDashPattern([1.2, 1], 0);
    doc.line(bOffset, legendY - 0.8, bOffset + 4.5, legendY - 0.8);
    doc.setLineDashPattern([], 0);
    doc.text(opts.seriesBName, bOffset + 6, legendY);
  }
}

function drawHorizontalBarsCard(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: {
    title: string;
    subtitle: string;
    items: { label: string; sublabel?: string; value: number; formatted: string }[];
  },
): void {
  doc.setFillColor(...WHITE);
  doc.setDrawColor(...SLATE_200);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...SLATE_900);
  const titleLine = doc.splitTextToSize(opts.title, w - 7)[0] ?? opts.title;
  doc.text(titleLine, x + 3.5, y + 5.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...SLATE_500);
  const subLine = doc.splitTextToSize(opts.subtitle, w - 7)[0] ?? opts.subtitle;
  doc.text(subLine, x + 3.5, y + 10);

  if (opts.items.length === 0) {
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_500);
    doc.text('Sem unidades selecionadas para comparação.', x + w / 2, y + h / 2, {
      align: 'center',
    });
    return;
  }

  const maxVal = Math.max(1, ...opts.items.map((i) => i.value));
  const areaTop = y + 13.5;
  const areaH = h - 16;
  const maxRows = Math.min(opts.items.length, 9);
  const rowStep = Math.min(8.5, areaH / Math.max(1, maxRows));
  const barWMax = w - 7;

  if (rowStep < 6.1) {
    // Compact single-line horizontal bars for shorter cards
    const labelW = Math.min(34, w * 0.28);
    const valW = 20;
    const inlineBarX = x + 3.5 + labelW + 2;
    const inlineBarW = Math.max(20, w - 7 - labelW - valW - 4);
    const inlineBarH = Math.min(2.2, Math.max(1.5, rowStep * 0.45));

    opts.items.slice(0, maxRows).forEach((item, idx) => {
      const ry = areaTop + idx * rowStep;
      const textY = ry + Math.min(3.1, rowStep * 0.65);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.4);
      doc.setTextColor(...SLATE_900);
      const leftText = item.sublabel ? `${item.label} · ${item.sublabel}` : item.label;
      doc.text(doc.splitTextToSize(leftText, labelW)[0] ?? leftText, x + 3.5, textY);

      const barY = ry + (rowStep - inlineBarH) * 0.35;
      doc.setFillColor(...SLATE_100);
      doc.roundedRect(inlineBarX, barY, inlineBarW, inlineBarH, 0.4, 0.4, 'F');
      if (item.value > 0) {
        const fillW = Math.max(1.5, (item.value / maxVal) * inlineBarW);
        doc.setFillColor(...EMERALD_MAIN);
        doc.roundedRect(inlineBarX, barY, fillW, inlineBarH, 0.4, 0.4, 'F');
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(...SLATE_900);
      doc.text(item.formatted, x + w - 3.5, textY, { align: 'right' });
    });
    return;
  }

  opts.items.slice(0, maxRows).forEach((item, idx) => {
    const ry = areaTop + idx * rowStep;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(rowStep < 6.8 ? 6.6 : 7);
    doc.setTextColor(...SLATE_900);
    const leftText = item.sublabel ? `${item.label} · ${item.sublabel}` : item.label;
    doc.text(doc.splitTextToSize(leftText, w - 34)[0] ?? leftText, x + 3.5, ry + 2.4);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(rowStep < 6.8 ? 6.7 : 7.2);
    doc.setTextColor(...SLATE_900);
    doc.text(item.formatted, x + w - 3.5, ry + 2.4, { align: 'right' });

    // Bar track
    const barY = ry + 3.5;
    const barH = rowStep < 6.8 ? 1.9 : 2.2;
    doc.setFillColor(...SLATE_100);
    doc.roundedRect(x + 3.5, barY, barWMax, barH, 0.5, 0.5, 'F');

    if (item.value > 0) {
      const fillW = Math.max(1.5, (item.value / maxVal) * barWMax);
      doc.setFillColor(...EMERALD_MAIN);
      doc.roundedRect(x + 3.5, barY, fillW, barH, 0.5, 0.5, 'F');
    }
  });
}

function drawStackedBarsCard(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: {
    title: string;
    subtitle: string;
    legend: { label: string; color: RGB }[];
    items: {
      label: string;
      sublabel?: string;
      rightSummary: string;
      totalForScale: number;
      segments: { value: number; color: RGB }[];
    }[];
  },
): void {
  doc.setFillColor(...WHITE);
  doc.setDrawColor(...SLATE_200);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...SLATE_900);
  doc.text(doc.splitTextToSize(opts.title, w - 7)[0] ?? opts.title, x + 3.5, y + 5.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...SLATE_500);
  doc.text(doc.splitTextToSize(opts.subtitle, w - 7)[0] ?? opts.subtitle, x + 3.5, y + 10);

  const maxScale = Math.max(1, ...opts.items.map((i) => i.totalForScale));
  const areaTop = y + 14.5;
  const areaH = h - 23;
  const maxRows = Math.min(opts.items.length, 9);
  const rowStep = Math.min(9.2, areaH / Math.max(1, maxRows));
  const barWMax = w - 7;

  opts.items.slice(0, maxRows).forEach((item, idx) => {
    const ry = areaTop + idx * rowStep;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...SLATE_900);
    const leftText = item.sublabel ? `${item.label} · ${item.sublabel}` : item.label;
    doc.text(doc.splitTextToSize(leftText, w * 0.48)[0] ?? leftText, x + 3.5, ry + 2.6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(...SLATE_700);
    doc.text(item.rightSummary, x + w - 3.5, ry + 2.6, { align: 'right' });

    const barY = ry + 3.8;
    const barH = 2.3;
    doc.setFillColor(...SLATE_100);
    doc.rect(x + 3.5, barY, barWMax, barH, 'F');

    const segSum = item.segments.reduce((acc, s) => acc + s.value, 0);
    if (segSum > 0) {
      const totalBarW = (item.totalForScale / maxScale) * barWMax;
      let curX = x + 3.5;
      item.segments.forEach((seg) => {
        if (seg.value <= 0) return;
        const segW = (seg.value / segSum) * totalBarW;
        doc.setFillColor(...seg.color);
        doc.rect(curX, barY, segW, barH, 'F');
        curX += segW;
      });
    }
  });

  // Bottom Legend
  const legendY = y + h - 4;
  doc.setDrawColor(...SLATE_100);
  doc.setLineWidth(0.2);
  doc.line(x + 3.5, legendY - 3.5, x + w - 3.5, legendY - 3.5);

  let lx = x + 4;
  opts.legend.forEach((leg) => {
    doc.setFillColor(...leg.color);
    doc.rect(lx, legendY - 2, 2.5, 2.2, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(...SLATE_600);
    doc.text(leg.label, lx + 3.5, legendY);
    lx += 8 + doc.getTextWidth(leg.label);
  });
}

function drawSetecConciliationAndAreasRow(
  doc: jsPDF,
  marginX: number,
  y: number,
  contentW: number,
  vals: {
    ind15: number;
    ind16: number;
    ind17: number;
    ind18: number;
    ind19: number;
    ind20: number;
    ind21: number;
    ind22: number;
    ind23: number;
    ind24: number;
    ind25: number;
  },
): number {
  const gap = 4;
  const cardW = (contentW - gap) / 2;
  const cardH = 52;

  // LEFT CARD: Conciliação e Termos de Compromisso
  doc.setFillColor(...WHITE);
  doc.setDrawColor(...SLATE_200);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, y, cardW, cardH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...SLATE_900);
  doc.text('Desempenho de Conciliação e Termos de Compromisso', marginX + 3.5, y + 5.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...SLATE_500);
  doc.text(
    `Realizadas: ${vals.ind18.toLocaleString('pt-BR')} · Não realizadas: ${vals.ind21.toLocaleString('pt-BR')}`,
    marginX + 3.5,
    y + 10,
  );

  // Stacked progress bar
  const barX = marginX + 3.5;
  const barY = y + 13;
  const barW = cardW - 7;
  doc.setFillColor(...SLATE_100);
  doc.rect(barX, barY, barW, 3, 'F');
  const audBase = vals.ind19 + vals.ind20 + vals.ind21;
  if (audBase > 0) {
    const w19 = (vals.ind19 / audBase) * barW;
    const w20 = (vals.ind20 / audBase) * barW;
    const w21 = (vals.ind21 / audBase) * barW;
    doc.setFillColor(...EMERALD_MAIN);
    doc.rect(barX, barY, w19, 3, 'F');
    doc.setFillColor(...AMBER_MAIN);
    doc.rect(barX + w19, barY, w20, 3, 'F');
    doc.setFillColor(...SLATE_400);
    doc.rect(barX + w19 + w20, barY, w21, 3, 'F');
  }

  // 3 mini boxes (19, 20, 21)
  const subGap = 2.5;
  const subW = (barW - subGap * 2) / 3;
  const subY = y + 18.5;
  const subH = 15.5;
  const boxes = [
    {
      label: '21 · Com Acordo',
      val: vals.ind19.toLocaleString('pt-BR'),
      sub: `${pct(vals.ind19, vals.ind18)} realizadas`,
      color: EMERALD_DARK,
    },
    {
      label: '22 · Sem Acordo',
      val: vals.ind20.toLocaleString('pt-BR'),
      sub: `${pct(vals.ind20, vals.ind18)} realizadas`,
      color: AMBER_DARK,
    },
    {
      label: '23 · Não Realizadas',
      val: vals.ind21.toLocaleString('pt-BR'),
      sub: 'Designadas pend.',
      color: SLATE_700,
    },
  ];
  boxes.forEach((b, i) => {
    const bx = barX + i * (subW + subGap);
    doc.setFillColor(...SLATE_50);
    doc.setDrawColor(...SLATE_200);
    doc.roundedRect(bx, subY, subW, subH, 1, 1, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...SLATE_500);
    doc.text(b.label, bx + 2, subY + 4.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...b.color);
    doc.text(b.val, bx + 2, subY + 9.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(...SLATE_500);
    doc.text(b.sub, bx + 2, subY + 13.6);
  });

  // Footer terms row
  doc.setDrawColor(...SLATE_100);
  doc.line(barX, y + 37, barX + barW, y + 37);
  [
    ['17 · Termos Firmados', vals.ind15.toLocaleString('pt-BR'), SLATE_900],
    ['18 · Em Andamento (últ. mês)', vals.ind16.toLocaleString('pt-BR'), SLATE_900],
    ['19 · Finalizados', vals.ind17.toLocaleString('pt-BR'), EMERALD_DARK],
  ].forEach(([lbl, val, col], i) => {
    const tx = barX + i * (barW / 3);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...SLATE_500);
    doc.text(lbl as string, tx, y + 41.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...(col as RGB));
    doc.text(val as string, tx, y + 47.2);
  });

  // RIGHT CARD: Balanço de Áreas Ambientais (hectares)
  const rx = marginX + cardW + gap;
  doc.setFillColor(...WHITE);
  doc.setDrawColor(...SLATE_200);
  doc.setLineWidth(0.25);
  doc.roundedRect(rx, y, cardW, cardH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...SLATE_900);
  doc.text('Balanço de Áreas Ambientais (hectares)', rx + 3.5, y + 5.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...EMERALD_DARK);
  doc.text(`${pct(vals.ind23 + vals.ind24, vals.ind22)} em recup./recup.`, rx + cardW - 3.5, y + 5.8, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...SLATE_500);
  doc.text('Área degradada em comparação à recuperação efetivada e em curso', rx + 3.5, y + 10);

  const maxHa = Math.max(1, vals.ind22, vals.ind23, vals.ind24);
  const haBars: { label: string; val: number; text: string; color: RGB }[] = [
    {
      label: '24 · Área Degradada',
      val: vals.ind22,
      text: `${formatIndicatorValue(vals.ind22, 'ind_22')} ha`,
      color: SLATE_700,
    },
    {
      label: '25 · Área Recuperada',
      val: vals.ind23,
      text: `${formatIndicatorValue(vals.ind23, 'ind_23')} ha`,
      color: EMERALD_MAIN,
    },
    {
      label: '26 · Em Processo de Recuperação (últ. mês)',
      val: vals.ind24,
      text: `${formatIndicatorValue(vals.ind24, 'ind_24')} ha`,
      color: EMERALD_LIGHT,
    },
  ];
  haBars.forEach((b, i) => {
    const by = y + 15 + i * 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...SLATE_900);
    doc.text(b.label, rx + 3.5, by + 2.5);
    doc.text(b.text, rx + cardW - 3.5, by + 2.5, { align: 'right' });

    doc.setFillColor(...SLATE_100);
    doc.roundedRect(rx + 3.5, by + 3.8, barW, 2.5, 0.5, 0.5, 'F');
    if (b.val > 0) {
      doc.setFillColor(...b.color);
      doc.roundedRect(rx + 3.5, by + 3.8, Math.max(1.5, (b.val / maxHa) * barW), 2.5, 0.5, 0.5, 'F');
    }
  });

  doc.setDrawColor(...SLATE_100);
  doc.line(rx + 3.5, y + 40, rx + cardW - 3.5, y + 40);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...SLATE_600);
  doc.text(`27 · Decisões Adm. de Penalidade: ${vals.ind25.toLocaleString('pt-BR')}`, rx + 3.5, y + 46);
  doc.text(
    `Recup./Em curso: ${formatIndicatorValue(vals.ind23 + vals.ind24, 'ind_23')} ha`,
    rx + cardW - 3.5,
    y + 46,
    { align: 'right' },
  );

  return y + cardH + 4;
}

function drawFaunaIntakePanelPdf(
  doc: jsPDF,
  marginX: number,
  y: number,
  contentW: number,
  opts: {
    ind07: number;
    ind08: number;
    ind34: number;
    ind12: number;
  },
): number {
  const h = 29;
  const intake = computeFaunaIntakeStats(opts);

  doc.setFillColor(...WHITE);
  doc.setDrawColor(...SLATE_200);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, y, contentW, h, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(...SLATE_900);
  doc.text('Comparativo dos Meios de Entrada de Fauna (08 + 09 + 10 + 14)', marginX + 3.5, y + 5.2);

  doc.setFontSize(7.2);
  doc.setTextColor(...SLATE_700);
  doc.text(
    `Total de entradas: ${intake.totalEntradas.toLocaleString('pt-BR')}`,
    marginX + contentW - 3.5,
    y + 5.2,
    { align: 'right' },
  );

  const barX = marginX + 3.5;
  const barY = y + 8;
  const barW = contentW - 7;
  doc.setFillColor(...SLATE_100);
  doc.rect(barX, barY, barW, 2.8, 'F');

  const items: { label: string; value: number; color: RGB }[] = [
    { label: '08 · Entrega Voluntária', value: intake.entregaVoluntaria, color: EMERALD_DARK },
    { label: '09 · Resg. Guarnição', value: intake.resgatadosGuarnicao, color: EMERALD_MAIN },
    { label: '10 · Entregues no Quartel', value: intake.resgatadosComunidade, color: AMBER_MAIN },
    { label: '14 · Apreendidos Proc. Adm. (SETEC)', value: intake.apreendidosAdm, color: SLATE_600 },
  ];

  let curX = barX;
  if (intake.totalEntradas > 0) {
    items.forEach((it) => {
      if (it.value <= 0) return;
      const w = (it.value / intake.totalEntradas) * barW;
      doc.setFillColor(...it.color);
      doc.rect(curX, barY, w, 2.8, 'F');
      curX += w;
    });
  }

  const colW = barW / 4;
  items.forEach((it, idx) => {
    const cx = barX + idx * colW;
    doc.setFillColor(...it.color);
    doc.rect(cx, y + 14.5, 2.3, 2.3, 'F');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(...SLATE_600);
    doc.text(it.label, cx + 3.4, y + 16.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...SLATE_900);
    doc.text(it.value.toLocaleString('pt-BR'), cx + 3.4, y + 23.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...SLATE_500);
    doc.text(pct(it.value, intake.totalEntradas), cx + colW - 4, y + 23.2, { align: 'right' });
  });

  return y + h + 3.5;
}

function drawP3SpheresPanelPdf(
  doc: jsPDF,
  marginX: number,
  y: number,
  contentW: number,
  h: number,
  opts: {
    periodLabel: string;
    ind01: number;
    ind03: number;
    ind05: number;
    ind06: number;
    ind33: number;
    groupingLabel: string;
    unitItems: {
      label: string;
      sublabel?: string;
      preventivaTotal: number;
      penalTotal: number;
      totalGeral: number;
    }[];
  },
): number {
  const stats = computeP3SphereStats({
    ind01: opts.ind01,
    ind03: opts.ind03,
    ind05: opts.ind05,
    ind06: opts.ind06,
    ind33: opts.ind33,
  });

  doc.setFillColor(...WHITE);
  doc.setDrawColor(...SLATE_200);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, y, contentW, h, 1.5, 1.5, 'FD');

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...SLATE_900);
  doc.text('Desdobramento Operacional: Esfera Preventiva × Esfera Penal', marginX + 3.5, y + 5.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.7);
  doc.setTextColor(...SLATE_500);
  doc.text(
    `${opts.periodLabel} · Esfera Penal = BOA's em NIPA's (05) + TC's (06) · Esfera Preventiva = Programações (03) + BO's (07) + Demais atendidas`,
    marginX + 3.5,
    y + 9.2,
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...SLATE_700);
  doc.text(
    `Total: ${stats.totalGeral.toLocaleString('pt-BR')} (${pct(stats.preventivaTotal, stats.totalGeral)} Prev. · ${pct(stats.penalTotal, stats.totalGeral)} Penal)`,
    marginX + contentW - 3.5,
    y + 5.2,
    { align: 'right' },
  );

  doc.setDrawColor(...SLATE_100);
  doc.line(marginX + 3.5, y + 11.2, marginX + contentW - 3.5, y + 11.2);

  // Left half: Split bar + 2 Sphere boxes
  const halfInnerW = (contentW - 12) / 2;
  const lx = marginX + 3.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(...EMERALD_DARK);
  doc.text(`Esfera Preventiva: ${pct(stats.preventivaTotal, stats.totalGeral)}`, lx, y + 14.8);
  doc.setTextColor(...AMBER_DARK);
  doc.text(`Esfera Penal: ${pct(stats.penalTotal, stats.totalGeral)}`, lx + halfInnerW, y + 14.8, {
    align: 'right',
  });

  // Main stacked bar
  const splitBarY = y + 16.2;
  const splitBarH = 3.2;
  doc.setFillColor(...SLATE_100);
  doc.roundedRect(lx, splitBarY, halfInnerW, splitBarH, 0.6, 0.6, 'F');
  if (stats.totalGeral > 0) {
    const prevW = (stats.preventivaTotal / stats.totalGeral) * halfInnerW;
    const penalW = (stats.penalTotal / stats.totalGeral) * halfInnerW;
    if (prevW > 0) {
      doc.setFillColor(...EMERALD_MAIN);
      doc.rect(lx, splitBarY, prevW, splitBarH, 'F');
    }
    if (penalW > 0) {
      doc.setFillColor(...AMBER_MAIN);
      doc.rect(lx + prevW, splitBarY, penalW, splitBarH, 'F');
    }
  }

  // Two breakdown boxes
  const boxTop = y + 21;
  const boxH = h - 23.5;
  const boxGap = 3;
  const boxW = (halfInnerW - boxGap) / 2;

  // Box 1: Esfera Preventiva
  doc.setFillColor(...EMERALD_TINT);
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(lx, boxTop, boxW, boxH, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...EMERALD_DARK);
  doc.text('Esfera Preventiva', lx + 2.5, boxTop + 4.2);
  doc.text(pct(stats.preventivaTotal, stats.totalGeral), lx + boxW - 2.5, boxTop + 4.2, {
    align: 'right',
  });

  doc.setFontSize(11.5);
  doc.text(stats.preventivaTotal.toLocaleString('pt-BR'), lx + 2.5, boxTop + 10.2);

  doc.setDrawColor(167, 243, 208);
  doc.line(lx + 2.5, boxTop + 12.2, lx + boxW - 2.5, boxTop + 12.2);

  const lineGap = Math.max(3.8, (boxH - 15) / 3);
  [
    ['03 · Prog. Operacionais', stats.programacoesOperacionais.toLocaleString('pt-BR')],
    ['07 · BO - Boletins', stats.bo.toLocaleString('pt-BR')],
    ['Demais atend. s/ lavratura', stats.demaisAtendidas.toLocaleString('pt-BR')],
  ].forEach(([lbl, val], idx) => {
    const ly = boxTop + 15.6 + idx * lineGap;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(...SLATE_700);
    doc.text(lbl, lx + 2.5, ly);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...SLATE_900);
    doc.text(val, lx + boxW - 2.5, ly, { align: 'right' });
  });

  // Box 2: Esfera Penal
  const bx2 = lx + boxW + boxGap;
  doc.setFillColor(255, 251, 235);
  doc.setDrawColor(253, 230, 138);
  doc.roundedRect(bx2, boxTop, boxW, boxH, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...AMBER_DARK);
  doc.text('Esfera Penal', bx2 + 2.5, boxTop + 4.2);
  doc.text(pct(stats.penalTotal, stats.totalGeral), bx2 + boxW - 2.5, boxTop + 4.2, {
    align: 'right',
  });

  doc.setFontSize(11.5);
  doc.text(stats.penalTotal.toLocaleString('pt-BR'), bx2 + 2.5, boxTop + 10.2);

  doc.setDrawColor(253, 230, 138);
  doc.line(bx2 + 2.5, boxTop + 12.2, bx2 + boxW - 2.5, boxTop + 12.2);

  [
    ["05 · BOA's -> NIPA's", stats.penalNipa.toLocaleString('pt-BR')],
    ["06 · BOA's -> TC's", stats.penalTc.toLocaleString('pt-BR')],
    ['Conv. penal s/ Atend. (01)', pct(stats.penalTotal, opts.ind01)],
  ].forEach(([lbl, val], idx) => {
    const ly = boxTop + 15.6 + idx * lineGap;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(...SLATE_700);
    doc.text(lbl, bx2 + 2.5, ly);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...SLATE_900);
    doc.text(val, bx2 + boxW - 2.5, ly, { align: 'right' });
  });

  // Right half: Unit / Company Stacked Comparison
  const rx = marginX + contentW / 2 + 2.5;
  const rw = halfInnerW;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...SLATE_900);
  doc.text(`Proporção por ${opts.groupingLabel}`, rx, y + 14.8);

  // Tiny legend on top right
  doc.setFillColor(...EMERALD_MAIN);
  doc.rect(rx + rw - 38, y + 12.8, 2.4, 2, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(...SLATE_600);
  doc.text('Preventiva', rx + rw - 34.8, y + 14.6);

  doc.setFillColor(...AMBER_MAIN);
  doc.rect(rx + rw - 18, y + 12.8, 2.4, 2, 'F');
  doc.text('Penal', rx + rw - 14.8, y + 14.6);

  const sorted = opts.unitItems.slice().sort((a, b) => b.totalGeral - a.totalGeral).slice(0, 9);
  const maxUnitTotal = Math.max(1, ...sorted.map((it) => it.totalGeral));
  const listTop = y + 17.5;
  const listH = h - 19.5;
  const rowStep = Math.min(5.4, listH / Math.max(1, sorted.length));
  const labelColW = 24;
  const valColW = 34;
  const barX = rx + labelColW + 2;
  const barMaxW = Math.max(20, rw - labelColW - valColW - 4);
  const barH = Math.min(2.3, Math.max(1.6, rowStep * 0.5));

  sorted.forEach((item, idx) => {
    const ry = listTop + idx * rowStep;
    const textY = ry + Math.min(2.8, rowStep * 0.65);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(...SLATE_900);
    doc.text(doc.splitTextToSize(item.label, labelColW)[0] ?? item.label, rx, textY);

    const by = ry + (rowStep - barH) * 0.35;
    doc.setFillColor(...SLATE_100);
    doc.rect(barX, by, barMaxW, barH, 'F');

    if (item.totalGeral > 0) {
      const scaleW = (item.totalGeral / maxUnitTotal) * barMaxW;
      const pW = (item.preventivaTotal / item.totalGeral) * scaleW;
      const penW = (item.penalTotal / item.totalGeral) * scaleW;
      if (pW > 0) {
        doc.setFillColor(...EMERALD_MAIN);
        doc.rect(barX, by, pW, barH, 'F');
      }
      if (penW > 0) {
        doc.setFillColor(...AMBER_MAIN);
        doc.rect(barX + pW, by, penW, barH, 'F');
      }
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.1);
    doc.setTextColor(...SLATE_700);
    doc.text(
      `Prev: ${item.preventivaTotal} · Pen: ${item.penalTotal} (${pct(item.penalTotal, item.totalGeral)})`,
      rx + rw,
      textY,
      { align: 'right' },
    );
  });

  return y + h + 3.5;
}

export async function exportAnalyticsToPdf(params: {
  rows: AggregatedRow[];
  reports: MonthlyReport[];
  statusFilteredReports: MonthlyReport[];
  units: OperationalUnitInfo[];
  profile: UserProfile;
  scopeLabel: string;
  periodLabel: string;
  year: number;
  includeDrafts: boolean;
  dashboardTab: 'OVERVIEW' | IndicatorSection;
  trendIndicatorKey?: IndicatorKey;
  compareIndicatorKey?: IndicatorKey;
  compareGrouping?: 'unit' | 'company';
  hasMultipleCompanies?: boolean;
  viewMode?: 'composite' | 'individual';
  companyFilter?: 'ALL' | CompanyId;
}): Promise<void> {
  const {
    rows,
    reports,
    statusFilteredReports,
    units,
    profile,
    scopeLabel,
    periodLabel,
    year,
    includeDrafts,
    dashboardTab,
    trendIndicatorKey = 'ind_01',
    compareIndicatorKey = 'ind_01',
    compareGrouping = 'unit',
    hasMultipleCompanies = false,
    viewMode = 'composite',
    companyFilter = 'ALL',
  } = params;

  const activeSection = dashboardTab !== 'OVERVIEW' ? dashboardTab : undefined;
  const rowMap = new Map<IndicatorKey, AggregatedRow>();
  for (const r of rows) rowMap.set(r.key, r);
  const getTotal = (key: IndicatorKey) => rowMap.get(key)?.total ?? 0;
  const getUnitVal = (key: IndicatorKey, unitId: OperationalUnitId) =>
    rowMap.get(key)?.byUnit[unitId] ?? 0;

  const monthlySum = (mVal: number, targetYear: number, key: IndicatorKey): number =>
    statusFilteredReports
      .filter((r) => r.year === targetYear && r.month === mVal)
      .reduce((acc, r) => acc + Number(r.indicators[key] ?? 0), 0);

  const showCompanyGrouping =
    hasMultipleCompanies && viewMode === 'composite' && compareGrouping === 'company';

  const buildUnitOrCompanyItems = (
    computeUnitValue: (unitId: OperationalUnitId) => number,
    formatValue: (v: number) => string,
  ) => {
    if (showCompanyGrouping) {
      return COMPANIES.filter((c) => companyFilter === 'ALL' || c.id === companyFilter)
        .map((c) => {
          const val = units
            .filter((u) => u.companyId === c.id)
            .reduce((acc, u) => acc + computeUnitValue(u.id), 0);
          return {
            label: c.shortName,
            sublabel: c.headquarters,
            value: val,
            formatted: formatValue(val),
          };
        })
        .sort((a, b) => b.value - a.value);
    }
    return units
      .map((u) => {
        const val = computeUnitValue(u.id);
        return {
          label: u.shortName,
          sublabel: u.companyLabel,
          value: val,
          formatted: formatValue(val),
        };
      })
      .sort((a, b) => b.value - a.value);
  };

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentW = pageWidth - marginX * 2;
  const halfW = (contentW - 4) / 2;

  // Institutional Header on Page 1
  const crestDataUrl = await loadImageAsDataUrl('/assets/aistudio/S_mbolo_do_2BPMA_d53e304e.png');
  if (crestDataUrl) {
    try {
      doc.addImage(crestDataUrl, 'PNG', marginX, 10, 17, 17);
    } catch {
      // ignore image errors
    }
  }

  const textStartX = crestDataUrl ? marginX + 21 : marginX;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_600);
  doc.text('POLÍCIA MILITAR DE SANTA CATARINA · COMANDO DE POLICIAMENTO AMBIENTAL', textStartX, 14);

  doc.setFontSize(13);
  doc.setTextColor(...SLATE_900);
  doc.text(
    `2º BPMA — Boletim Estatístico Consolidado${
      activeSection ? ` · Seção ${activeSection}` : ' (Visão Geral e Dashboards)'
    }`,
    textStartX,
    20,
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_600);
  doc.text('SIGEA — Sistema Integrado de Gestão Estatística Ambiental', textStartX, 25);

  doc.setFontSize(8);
  doc.text(`Emissão: ${new Date().toLocaleString('pt-BR')}`, pageWidth - marginX, 14, {
    align: 'right',
  });
  doc.text(`Responsável: ${profile.rank} ${profile.fullName}`, pageWidth - marginX, 19, {
    align: 'right',
  });
  doc.text(`Competências no recorte: ${reports.length}`, pageWidth - marginX, 24, {
    align: 'right',
  });

  doc.setDrawColor(...SLATE_900);
  doc.setLineWidth(0.5);
  doc.line(marginX, 29, pageWidth - marginX, 29);

  doc.setFontSize(8.2);
  doc.setTextColor(...SLATE_700);
  doc.text(
    `Escopo: ${scopeLabel}   |   Período: ${periodLabel}   |   Visão: ${
      activeSection ? `Seção ${activeSection}` : 'Geral + Todas as Seções (P3, FAUNA, SETEC, GEA, P1)'
    }   |   Base: ${includeDrafts ? 'Consolidados + Rascunhos' : 'Somente Consolidados'}`,
    marginX,
    34.5,
  );

  let cursorY = 39;

  const buildSphereUnitItems = () => {
    if (showCompanyGrouping) {
      return COMPANIES.filter((c) => companyFilter === 'ALL' || c.id === companyFilter).map((c) => {
        const cu = units.filter((u) => u.companyId === c.id);
        const sumK = (k: IndicatorKey) => cu.reduce((acc, u) => acc + getUnitVal(k, u.id), 0);
        const s = computeP3SphereStats({
          ind01: sumK('ind_01'),
          ind03: sumK('ind_03'),
          ind05: sumK('ind_05'),
          ind06: sumK('ind_06'),
          ind33: sumK('ind_33'),
        });
        return {
          label: c.shortName,
          sublabel: c.headquarters,
          preventivaTotal: s.preventivaTotal,
          penalTotal: s.penalTotal,
          totalGeral: s.totalGeral,
        };
      });
    }
    return units.map((u) => {
      const s = computeP3SphereStats({
        ind01: getUnitVal('ind_01', u.id),
        ind03: getUnitVal('ind_03', u.id),
        ind05: getUnitVal('ind_05', u.id),
        ind06: getUnitVal('ind_06', u.id),
        ind33: getUnitVal('ind_33', u.id),
      });
      return {
        label: u.shortName,
        sublabel: u.companyLabel,
        preventivaTotal: s.preventivaTotal,
        penalTotal: s.penalTotal,
        totalGeral: s.totalGeral,
      };
    });
  };

  // Helper to render each section's visual dashboard
  const renderSectionDashboard = (sec: IndicatorSection, startY: number, includeTable: boolean) => {
    const secMeta = SECTIONS.find((s) => s.id === sec);
    let y = startY;

    if (sec === 'P3') {
      const i01 = getTotal('ind_01');
      const i02 = getTotal('ind_02');
      const i03 = getTotal('ind_03');
      const i04 = getTotal('ind_04');
      const i05 = getTotal('ind_05');
      const i06 = getTotal('ind_06');
      const i33 = getTotal('ind_33');
      const totalDemanda = i01 + i02;

      y = drawSectionBanner(doc, marginX, y, contentW, {
        title: secMeta?.label ?? 'P3 — Operações e Policiamento',
        subtitle: `Indicadores 01 a 07 · ${periodLabel}`,
        rightMetric: `Taxa global de atendimento: ${pct(i01, totalDemanda)}`,
      });

      y = drawKpiCardsRow(doc, marginX, y, contentW, [
        {
          label: '01 · Ocorr. Atendidas',
          value: formatIndicatorValue(i01, 'ind_01'),
          sub: `Resolução: ${pct(i01, totalDemanda)}`,
        },
        {
          label: '02 · Ocorr. Pendentes',
          value: formatIndicatorValue(i02, 'ind_02'),
          sub: 'Últ. mês · não somado',
          accent: 'amber',
        },
        {
          label: '03 · Prog. Operacionais',
          value: formatIndicatorValue(i03, 'ind_03'),
          sub: `Razão prog./atend.: ${ratio(i03, i01)}x`,
          accent: 'emerald',
        },
        {
          label: "05 · BOA's → NIPA's",
          value: formatIndicatorValue(i05, 'ind_05'),
          sub: `Esfera Penal: ${pct(i05, i01)}`,
        },
        {
          label: "06 · BOA's → TC's",
          value: formatIndicatorValue(i06, 'ind_06'),
          sub: `Esfera Penal: ${pct(i06, i01)}`,
        },
        {
          label: '07 · BO - Boletins',
          value: formatIndicatorValue(i33, 'ind_33'),
          sub: `Preventivo: ${pct(i33, i01)}`,
        },
        {
          label: '04 · Armas Apreendidas',
          value: formatIndicatorValue(i04, 'ind_04'),
          sub: 'Armas de fogo no período',
        },
      ]);

      y = drawP3SpheresPanelPdf(doc, marginX, y, contentW, 54, {
        periodLabel,
        ind01: i01,
        ind03: i03,
        ind05: i05,
        ind06: i06,
        ind33: i33,
        groupingLabel: showCompanyGrouping ? 'Companhia' : 'Unidade',
        unitItems: buildSphereUnitItems(),
      });

      const chartH = Math.min(82, Math.max(56, pageHeight - 16 - y));
      const p3TrendData = MONTHS_PT.map((m) => ({
        short: m.short,
        a: monthlySum(m.value, year, 'ind_01'),
        b: monthlySum(m.value, year, 'ind_02'),
      }));
      drawDualLineChartCard(doc, marginX, y, halfW, chartH, {
        title: `Evolução Mensal P3 (${year})`,
        subtitle: 'Ocorrências atendidas (01) vs. saldo pendente absoluto por mês (02)',
        seriesAName: 'Atendidas (01)',
        seriesBName: 'Pendentes (02)',
        data: p3TrendData,
      });

      const p3Items = buildUnitOrCompanyItems(
        (uId) => getUnitVal('ind_01', uId),
        (v) => formatIndicatorValue(v, 'ind_01'),
      );
      drawHorizontalBarsCard(doc, marginX + halfW + 4, y, halfW, chartH, {
        title: 'Comparativo P3 — Ocorrências Atendidas (01)',
        subtitle: periodLabel,
        items: p3Items,
      });

      y += chartH + 5;
      if (includeTable) {
        if (y > pageHeight - 50) {
          doc.addPage();
          y = 14;
        }
        renderSectionRowsTable(rows.filter((r) => r.section === 'P3'), y, {
          label: 'Taxa de Atendimento (01 ÷ (01 + 02))',
          total: pct(i01, totalDemanda),
          byUnit: (uId) => {
            const u01 = getUnitVal('ind_01', uId);
            const u02 = getUnitVal('ind_02', uId);
            return pct(u01, u01 + u02);
          },
        });
      }
      return;
    }

    if (sec === 'FAUNA') {
      const i07 = getTotal('ind_07');
      const i08 = getTotal('ind_08');
      const i34 = getTotal('ind_34');
      const i09 = getTotal('ind_09');
      const i10 = getTotal('ind_10');
      const i11 = getTotal('ind_11');
      const i12 = getTotal('ind_12');
      const totalEntradas = computeFaunaIntakeStats({
        ind07: i07,
        ind08: i08,
        ind34: i34,
        ind12: i12,
      }).totalEntradas;
      const unitEnt = (uId: OperationalUnitId) =>
        computeFaunaIntakeStats({
          ind07: getUnitVal('ind_07', uId),
          ind08: getUnitVal('ind_08', uId),
          ind34: getUnitVal('ind_34', uId),
          ind12: getUnitVal('ind_12', uId),
        }).totalEntradas;

      y = drawSectionBanner(doc, marginX, y, contentW, {
        title: secMeta?.label ?? 'FAUNA — Atendimento e Destinação',
        subtitle: `Indicadores 08 a 13 (+ 14 Apreensões SETEC) · ${periodLabel}`,
        rightMetric: `Soltura sobre entradas: ${pct(i09, totalEntradas)}`,
      });

      y = drawKpiCardsRow(doc, marginX, y, contentW, [
        {
          label: 'Entradas (08–10, 14)',
          value: totalEntradas.toLocaleString('pt-BR'),
          sub: 'Todos os meios de entrada',
        },
        {
          label: '09 · Resg. Guarnição',
          value: formatIndicatorValue(i08, 'ind_08'),
          sub: `Participação: ${pct(i08, totalEntradas)}`,
        },
        {
          label: '10 · Entregues Quartel',
          value: formatIndicatorValue(i34, 'ind_34'),
          sub: `Comunidade: ${pct(i34, totalEntradas)}`,
        },
        {
          label: '11 · Animais Soltos',
          value: formatIndicatorValue(i09, 'ind_09'),
          sub: `Taxa de soltura: ${pct(i09, totalEntradas)}`,
          accent: 'emerald',
        },
        {
          label: '12 · Hospital Veterinário',
          value: formatIndicatorValue(i10, 'ind_10'),
          sub: `Sobre entradas: ${pct(i10, totalEntradas)}`,
        },
        {
          label: '13 · Encaminhados CETAS',
          value: formatIndicatorValue(i11, 'ind_11'),
          sub: `Sobre entradas: ${pct(i11, totalEntradas)}`,
        },
      ]);

      y = drawFaunaIntakePanelPdf(doc, marginX, y, contentW, {
        ind07: i07,
        ind08: i08,
        ind34: i34,
        ind12: i12,
      });

      const chartH = Math.min(82, Math.max(58, pageHeight - 16 - y));
      const faunaTrend = MONTHS_PT.map((m) => ({
        short: m.short,
        a:
          monthlySum(m.value, year, 'ind_07') +
          monthlySum(m.value, year, 'ind_08') +
          monthlySum(m.value, year, 'ind_34') +
          monthlySum(m.value, year, 'ind_12'),
        b: monthlySum(m.value, year, 'ind_09'),
      }));
      drawDualLineChartCard(doc, marginX, y, halfW, chartH, {
        title: `Entradas e Solturas de Fauna (${year})`,
        subtitle: 'Total entradas (08+09+10+14) em comparação às solturas (11)',
        seriesAName: 'Entradas (08+09+10+14)',
        seriesBName: 'Soltos (11)',
        data: faunaTrend,
      });

      const flowItems = (
        showCompanyGrouping
          ? COMPANIES.filter((c) => companyFilter === 'ALL' || c.id === companyFilter).map((c) => {
              const cu = units.filter((u) => u.companyId === c.id);
              const ent = cu.reduce((a, u) => a + unitEnt(u.id), 0);
              const sol = cu.reduce((a, u) => a + getUnitVal('ind_09', u.id), 0);
              const hv = cu.reduce((a, u) => a + getUnitVal('ind_10', u.id), 0);
              const cetas = cu.reduce((a, u) => a + getUnitVal('ind_11', u.id), 0);
              return { label: c.shortName, sublabel: c.headquarters, ent, sol, hv, cetas };
            })
          : units.map((u) => ({
              label: u.shortName,
              sublabel: u.companyLabel,
              ent: unitEnt(u.id),
              sol: getUnitVal('ind_09', u.id),
              hv: getUnitVal('ind_10', u.id),
              cetas: getUnitVal('ind_11', u.id),
            }))
      ).sort((a, b) => b.ent - a.ent);

      drawStackedBarsCard(doc, marginX + halfW + 4, y, halfW, chartH, {
        title: `Fluxo de Destinação por ${showCompanyGrouping ? 'Companhia' : 'Unidade'}`,
        subtitle: `${periodLabel} · Comparação de saídas em relação às entradas`,
        legend: [
          { label: 'Soltos (11)', color: EMERALD_MAIN },
          { label: 'Hospital Vet. (12)', color: AMBER_MAIN },
          { label: 'CETAS (13)', color: SLATE_600 },
        ],
        items: flowItems.map((it) => ({
          label: it.label,
          sublabel: it.sublabel,
          rightSummary: `Ent: ${it.ent} · Sol: ${it.sol} · HV: ${it.hv} · CETAS: ${it.cetas}`,
          totalForScale: Math.max(it.ent, it.sol + it.hv + it.cetas),
          segments: [
            { value: it.sol, color: EMERALD_MAIN },
            { value: it.hv, color: AMBER_MAIN },
            { value: it.cetas, color: SLATE_600 },
          ],
        })),
      });

      y += chartH + 5;
      if (includeTable) {
        if (y > pageHeight - 50) {
          doc.addPage();
          y = 14;
        }
        renderSectionRowsTable(rows.filter((r) => r.section === 'FAUNA'), y, {
          label: 'Total Entradas (08 + 09 + 10 + 14)',
          total: totalEntradas.toLocaleString('pt-BR'),
          byUnit: (uId) => unitEnt(uId).toLocaleString('pt-BR'),
        });
      }
      return;
    }

    if (sec === 'SETEC') {
      const i12 = getTotal('ind_12');
      const i13 = getTotal('ind_13');
      const i14 = getTotal('ind_14');
      const i15 = getTotal('ind_15');
      const i16 = getTotal('ind_16');
      const i17 = getTotal('ind_17');
      const i18 = getTotal('ind_18');
      const i19 = getTotal('ind_19');
      const i20 = getTotal('ind_20');
      const i21 = getTotal('ind_21');
      const i22 = getTotal('ind_22');
      const i23 = getTotal('ind_23');
      const i24 = getTotal('ind_24');
      const i25 = getTotal('ind_25');

      y = drawSectionBanner(doc, marginX, y, contentW, {
        title: secMeta?.label ?? 'SETEC — Processos e Área Ambiental',
        subtitle: `Indicadores 14 a 27 · ${periodLabel}`,
        rightMetric: `Taxa de acordo em audiências: ${pct(i19, i18)}`,
      });

      y = drawKpiCardsRow(doc, marginX, y, contentW, [
        {
          label: '16 · AIAs Lavrados',
          value: formatIndicatorValue(i14, 'ind_14'),
          sub: 'Autos de Infração Amb.',
        },
        {
          label: '14 · Animais Apreendidos',
          value: formatIndicatorValue(i12, 'ind_12'),
          sub: `Fiel deposit. (15): ${formatIndicatorValue(i13, 'ind_13')}`,
        },
        {
          label: '20 · Audiências Realizadas',
          value: formatIndicatorValue(i18, 'ind_18'),
          sub: `Com acordo (21): ${pct(i19, i18)}`,
          accent: 'emerald',
        },
        {
          label: '17 · Termos Firmados',
          value: formatIndicatorValue(i15, 'ind_15'),
          sub: `Andam. (últ. mês): ${i16.toLocaleString('pt-BR')} · Final.: ${i17.toLocaleString('pt-BR')}`,
        },
        {
          label: '27 · Decisões Penalidade',
          value: formatIndicatorValue(i25, 'ind_25'),
          sub: 'Decisões administrativas',
        },
        {
          label: '24 · Área Degradada (ha)',
          value: formatIndicatorValue(i22, 'ind_22'),
          sub: `Recup. (25): ${formatIndicatorValue(i23, 'ind_23')} ha`,
        },
      ]);

      y = drawSetecConciliationAndAreasRow(doc, marginX, y, contentW, {
        ind15: i15,
        ind16: i16,
        ind17: i17,
        ind18: i18,
        ind19: i19,
        ind20: i20,
        ind21: i21,
        ind22: i22,
        ind23: i23,
        ind24: i24,
        ind25: i25,
      });

      if (y + 72 > pageHeight - 15) {
        doc.addPage();
        y = 14;
      }

      const chartH = Math.min(82, pageHeight - 16 - y);
      const setecTrend = MONTHS_PT.map((m) => ({
        short: m.short,
        a: monthlySum(m.value, year, 'ind_14'),
        b: monthlySum(m.value, year - 1, 'ind_14'),
      }));
      drawDualLineChartCard(doc, marginX, y, halfW, chartH, {
        title: `Evolução Mensal SETEC — AIAs Lavrados (${year} vs ${year - 1})`,
        subtitle: 'Autos de Infração Ambiental lavrados mês a mês',
        seriesAName: String(year),
        seriesBName: String(year - 1),
        data: setecTrend,
      });

      const setecItems = buildUnitOrCompanyItems(
        (uId) => getUnitVal('ind_14', uId),
        (v) => formatIndicatorValue(v, 'ind_14'),
      );
      drawHorizontalBarsCard(doc, marginX + halfW + 4, y, halfW, chartH, {
        title: 'Comparativo SETEC — AIAs Lavrados (16)',
        subtitle: periodLabel,
        items: setecItems,
      });

      y += chartH + 5;
      if (includeTable) {
        if (y > pageHeight - 50) {
          doc.addPage();
          y = 14;
        }
        renderSectionRowsTable(rows.filter((r) => r.section === 'SETEC'), y, {
          label: 'Taxa de Acordo em Audiências (21 ÷ 20)',
          total: pct(i19, i18),
          byUnit: (uId) => pct(getUnitVal('ind_19', uId), getUnitVal('ind_18', uId)),
        });
      }
      return;
    }

    if (sec === 'GEA') {
      const i27 = getTotal('ind_27');
      const i28 = getTotal('ind_28');
      const i29 = getTotal('ind_29');
      const i30 = getTotal('ind_30');
      const i31 = getTotal('ind_31');
      const totalProa = i29 + i30 + i31;

      y = drawSectionBanner(doc, marginX, y, contentW, {
        title: secMeta?.label ?? 'GEA — Educação Ambiental e PROA',
        subtitle: `Indicadores 28 a 32 · ${periodLabel}`,
        rightMetric: `Média por palestra: ${ratio(i28, i27)} pessoas`,
      });

      y = drawKpiCardsRow(doc, marginX, y, contentW, [
        {
          label: '28 · Palestras Realizadas',
          value: formatIndicatorValue(i27, 'ind_27'),
          sub: `Média/palestra: ${ratio(i28, i27)}`,
        },
        {
          label: '29 · Pessoas Atendidas',
          value: formatIndicatorValue(i28, 'ind_28'),
          sub: 'Público em palestras',
          accent: 'emerald',
        },
        {
          label: '30–32 · Total PROA',
          value: totalProa.toLocaleString('pt-BR'),
          sub: 'Kids + Adolesc. + Comun.',
        },
        {
          label: '30 · PROA Kids',
          value: formatIndicatorValue(i29, 'ind_29'),
          sub: `Do PROA: ${pct(i29, totalProa)}`,
        },
        {
          label: '31 · PROA Adolescentes',
          value: formatIndicatorValue(i30, 'ind_30'),
          sub: `Do PROA: ${pct(i30, totalProa)}`,
        },
        {
          label: '32 · PROA Comunidade',
          value: formatIndicatorValue(i31, 'ind_31'),
          sub: `Do PROA: ${pct(i31, totalProa)}`,
        },
      ]);

      const chartH = 104;
      const geaTrend = MONTHS_PT.map((m) => ({
        short: m.short,
        a: monthlySum(m.value, year, 'ind_28'),
        b: monthlySum(m.value, year - 1, 'ind_28'),
      }));
      drawDualLineChartCard(doc, marginX, y, halfW, chartH, {
        title: `Evolução Mensal GEA — Pessoas Atendidas (${year} vs ${year - 1})`,
        subtitle: 'Público alcançado em palestras (Ind. 29)',
        seriesAName: String(year),
        seriesBName: String(year - 1),
        data: geaTrend,
      });

      const proaItems = (
        showCompanyGrouping
          ? COMPANIES.filter((c) => companyFilter === 'ALL' || c.id === companyFilter).map((c) => {
              const cu = units.filter((u) => u.companyId === c.id);
              const kids = cu.reduce((a, u) => a + getUnitVal('ind_29', u.id), 0);
              const adol = cu.reduce((a, u) => a + getUnitVal('ind_30', u.id), 0);
              const com = cu.reduce((a, u) => a + getUnitVal('ind_31', u.id), 0);
              return { label: c.shortName, sublabel: c.headquarters, kids, adol, com, total: kids + adol + com };
            })
          : units.map((u) => {
              const kids = getUnitVal('ind_29', u.id);
              const adol = getUnitVal('ind_30', u.id);
              const com = getUnitVal('ind_31', u.id);
              return { label: u.shortName, sublabel: u.companyLabel, kids, adol, com, total: kids + adol + com };
            })
      ).sort((a, b) => b.total - a.total);

      drawStackedBarsCard(doc, marginX + halfW + 4, y, halfW, chartH, {
        title: `Composição PROA por ${showCompanyGrouping ? 'Companhia' : 'Unidade'}`,
        subtitle: periodLabel,
        legend: [
          { label: 'PROA Kids (30)', color: EMERALD_MAIN },
          { label: 'Adolescentes (31)', color: AMBER_MAIN },
          { label: 'Comunidade (32)', color: SLATE_600 },
        ],
        items: proaItems.map((it) => ({
          label: it.label,
          sublabel: it.sublabel,
          rightSummary: `PROA: ${it.total} (${it.kids}K · ${it.adol}A · ${it.com}C)`,
          totalForScale: it.total,
          segments: [
            { value: it.kids, color: EMERALD_MAIN },
            { value: it.adol, color: AMBER_MAIN },
            { value: it.com, color: SLATE_600 },
          ],
        })),
      });

      y += chartH + 5;
      if (includeTable) {
        if (y > pageHeight - 50) {
          doc.addPage();
          y = 14;
        }
        renderSectionRowsTable(rows.filter((r) => r.section === 'GEA'), y, {
          label: 'Média de Pessoas por Palestra (29 ÷ 28)',
          total: ratio(i28, i27),
          byUnit: (uId) => ratio(getUnitVal('ind_28', uId), getUnitVal('ind_27', uId)),
        });
      }
      return;
    }

    // P1
    const efTotal = getTotal('ind_32');
    const ocTotal = getTotal('ind_01');
    const prTotal = getTotal('ind_03');
    const aiaTotal = getTotal('ind_14');
    const populatedCount = units.filter((u) => getUnitVal('ind_32', u.id) > 0).length;
    const avgPerUnit = populatedCount > 0 ? efTotal / populatedCount : 0;

    const p1Trend = MONTHS_PT.map((m) => ({
      short: m.short,
      a: monthlySum(m.value, year, 'ind_32'),
      b: monthlySum(m.value, year - 1, 'ind_32'),
    }));
    const nonZeroP1 = p1Trend.filter((d) => d.a > 0);
    const delta =
      nonZeroP1.length >= 2 ? nonZeroP1[nonZeroP1.length - 1].a - nonZeroP1[0].a : 0;

    y = drawSectionBanner(doc, marginX, y, contentW, {
      title: secMeta?.label ?? 'P1 — Recursos Humanos e Capacidade Operacional',
      subtitle: `Indicador 33 (valor absoluto mensal · não somado) · ${periodLabel}`,
      rightMetric: `Unidades informadas: ${populatedCount}/${units.length}`,
    });

    y = drawKpiCardsRow(doc, marginX, y, contentW, [
      {
        label: '33 · Efetivo Total Atual',
        value: formatIndicatorValue(efTotal, 'ind_32'),
        sub: 'Últ. mês · não somado',
        accent: 'emerald',
      },
      {
        label: `Variação em ${year}`,
        value: delta > 0 ? `+${delta}` : String(delta),
        sub:
          nonZeroP1.length > 0
            ? `${nonZeroP1[0].short} (${nonZeroP1[0].a}) -> ${nonZeroP1[nonZeroP1.length - 1].short} (${nonZeroP1[nonZeroP1.length - 1].a})`
            : 'Sem lançamentos no ano',
        accent: delta > 0 ? 'emerald' : delta < 0 ? 'amber' : 'slate',
      },
      {
        label: 'Média por Unidade',
        value: avgPerUnit.toLocaleString('pt-BR', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }),
        sub: 'Policiais por unidade ativa',
      },
      {
        label: 'Ocorrências / Policial',
        value: ratio(ocTotal, efTotal),
        sub: 'Ind. 01 ÷ Efetivo (33)',
      },
      {
        label: 'Prog. Operac. / Policial',
        value: ratio(prTotal, efTotal),
        sub: 'Ind. 03 ÷ Efetivo (33)',
      },
      {
        label: 'AIAs / Policial',
        value: ratio(aiaTotal, efTotal),
        sub: 'Ind. 16 ÷ Efetivo (33)',
      },
    ]);

    const chartH = 74;
    drawDualLineChartCard(doc, marginX, y, halfW, chartH, {
      title: `Efetivo Absoluto Mês a Mês (${year} vs ${year - 1})`,
      subtitle: 'Quantidade absoluta existente em cada mês (não acumulado)',
      seriesAName: String(year),
      seriesBName: String(year - 1),
      data: p1Trend,
    });

    const efItems = buildUnitOrCompanyItems(
      (uId) => getUnitVal('ind_32', uId),
      (v) => `${Math.round(v).toLocaleString('pt-BR')} PMs`,
    );
    drawHorizontalBarsCard(doc, marginX + halfW + 4, y, halfW, chartH, {
      title: 'Distribuição Atual do Efetivo (33)',
      subtitle: `${periodLabel} · Efetivo na última competência preenchida`,
      items: efItems,
    });

    y += chartH + 4;
    if (includeTable) {
      if (y + 38 > pageHeight - 15) {
        doc.addPage();
        y = 14;
      }
      renderP1WorkloadTable(y);
    }
  };

  function renderSectionRowsTable(
    scopedRows: AggregatedRow[],
    startY: number,
    extraRow?: { label: string; total: string; byUnit: (uId: OperationalUnitId) => string },
  ): void {
    const showUnitsCols = units.length > 1;
    const headRow = [
      'Aba',
      'Seção',
      'Indicador',
      'Total Consolidado',
      ...(showUnitsCols ? units.map((u) => u.shortName) : []),
    ];

    const bodyRows: string[][] = scopedRows.map((row) => {
      const labelText = `${row.label}${row.unitLabel === 'ha' ? ' (ha)' : ''}${
        row.aggregation === 'snapshot' ? ' · Últ. competência (não somado)' : ''
      }`;
      return [
        row.code,
        row.section,
        labelText,
        formatIndicatorValue(row.total, row.key),
        ...(showUnitsCols
          ? units.map((u) => formatIndicatorValue(row.byUnit[u.id] ?? 0, row.key))
          : []),
      ];
    });

    if (extraRow) {
      bodyRows.push([
        '—',
        'CALC',
        extraRow.label,
        extraRow.total,
        ...(showUnitsCols ? units.map((u) => extraRow.byUnit(u.id)) : []),
      ]);
    }

    const columnStyles: Record<
      number,
      {
        halign?: 'left' | 'right' | 'center';
        cellWidth?: number;
        fontStyle?: 'bold' | 'normal';
        fillColor?: [number, number, number];
      }
    > = {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 16, fontStyle: 'bold' },
      2: { cellWidth: showUnitsCols ? 74 : 210 },
      3: { halign: 'right', fontStyle: 'bold', fillColor: EMERALD_TINT },
    };
    if (showUnitsCols) {
      for (let i = 0; i < units.length; i++) {
        columnStyles[4 + i] = { halign: 'right' };
      }
    }

    autoTable(doc, {
      startY,
      margin: { left: marginX, right: marginX, bottom: 15 },
      head: [headRow],
      body: bodyRows,
      theme: 'grid',
      styles: {
        fontSize: showUnitsCols ? 7.1 : 8.2,
        cellPadding: scopedRows.length > 20 ? 1.35 : 1.7,
        textColor: [30, 41, 59],
        lineColor: SLATE_200,
        lineWidth: 0.2,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: EMERALD_DARK,
        textColor: WHITE,
        fontStyle: 'bold',
        fontSize: showUnitsCols ? 7 : 8,
      },
      alternateRowStyles: {
        fillColor: SLATE_50,
      },
      columnStyles,
    });
  }

  function renderP1WorkloadTable(startY: number): void {
    const efTotal = getTotal('ind_32');
    const head = [
      [
        'Unidade',
        'Companhia',
        'Efetivo Atual (33)',
        '% Efetivo',
        'Ocorr. (01)',
        'Ocorr./PM',
        'Prog. (03)',
        'Prog./PM',
        'AIAs (16)',
        'AIAs/PM',
      ],
    ];
    const body = units.map((u) => {
      const ef = getUnitVal('ind_32', u.id);
      const oc = getUnitVal('ind_01', u.id);
      const pr = getUnitVal('ind_03', u.id);
      const aia = getUnitVal('ind_14', u.id);
      return [
        u.name,
        u.companyLabel,
        ef.toLocaleString('pt-BR'),
        pct(ef, efTotal),
        oc.toLocaleString('pt-BR'),
        ratio(oc, ef),
        pr.toLocaleString('pt-BR'),
        ratio(pr, ef),
        aia.toLocaleString('pt-BR'),
        ratio(aia, ef),
      ];
    });
    body.push([
      'Total / Média do Escopo',
      '—',
      efTotal.toLocaleString('pt-BR'),
      '100,0%',
      getTotal('ind_01').toLocaleString('pt-BR'),
      ratio(getTotal('ind_01'), efTotal),
      getTotal('ind_03').toLocaleString('pt-BR'),
      ratio(getTotal('ind_03'), efTotal),
      getTotal('ind_14').toLocaleString('pt-BR'),
      ratio(getTotal('ind_14'), efTotal),
    ]);

    autoTable(doc, {
      startY,
      margin: { left: marginX, right: marginX, bottom: 15 },
      head,
      body,
      theme: 'grid',
      styles: {
        fontSize: 7.6,
        cellPadding: 1.8,
        textColor: [30, 41, 59],
        lineColor: SLATE_200,
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: EMERALD_DARK,
        textColor: WHITE,
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { fontStyle: 'bold' },
        2: { halign: 'right', fontStyle: 'bold', fillColor: EMERALD_TINT },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right' },
        8: { halign: 'right' },
        9: { halign: 'right' },
      },
    });
  }

  if (activeSection) {
    // Specific section dashboard + its detailed table
    renderSectionDashboard(activeSection, cursorY, true);
    cursorY = getLastY(doc, pageHeight - 25) + 6;
  } else {
    // OVERVIEW: Page 1 — 6 General KPIs + P3 Spheres + Overview Line & Comparison Charts
    cursorY = drawKpiCardsRow(doc, marginX, cursorY, contentW, [
      {
        label: '01 · Ocorrências Atendidas',
        value: formatIndicatorValue(getTotal('ind_01'), 'ind_01'),
        sub: `Pendentes (02): ${formatIndicatorValue(getTotal('ind_02'), 'ind_02')}`,
      },
      {
        label: '03 · Prog. Operacionais',
        value: formatIndicatorValue(getTotal('ind_03'), 'ind_03'),
        sub: `BO's (07): ${formatIndicatorValue(getTotal('ind_33'), 'ind_33')}`,
      },
      {
        label: '16 · AIAs Lavrados',
        value: formatIndicatorValue(getTotal('ind_14'), 'ind_14'),
        sub: `Audiências (20): ${formatIndicatorValue(getTotal('ind_18'), 'ind_18')}`,
      },
      {
        label: 'Entradas Fauna (08–10, 14)',
        value: computeFaunaIntakeStats({
          ind07: getTotal('ind_07'),
          ind08: getTotal('ind_08'),
          ind34: getTotal('ind_34'),
          ind12: getTotal('ind_12'),
        }).totalEntradas.toLocaleString('pt-BR'),
        sub: `Solturas (11): ${formatIndicatorValue(getTotal('ind_09'), 'ind_09')}`,
      },
      {
        label: '24 · Área Degradada (ha)',
        value: formatIndicatorValue(getTotal('ind_22'), 'ind_22'),
        sub: `Recup. (25): ${formatIndicatorValue(getTotal('ind_23'), 'ind_23')} ha`,
      },
      {
        label: '33 · Efetivo Total (P1)',
        value: formatIndicatorValue(getTotal('ind_32'), 'ind_32'),
        sub: 'Últ. mês · não somado',
        accent: 'emerald',
      },
    ]);

    cursorY = drawP3SpheresPanelPdf(doc, marginX, cursorY, contentW, 52, {
      periodLabel,
      ind01: getTotal('ind_01'),
      ind03: getTotal('ind_03'),
      ind05: getTotal('ind_05'),
      ind06: getTotal('ind_06'),
      ind33: getTotal('ind_33'),
      groupingLabel: showCompanyGrouping ? 'Companhia' : 'Unidade',
      unitItems: buildSphereUnitItems(),
    });

    const trendDef = INDICATORS.find((i) => i.key === trendIndicatorKey) ?? INDICATORS[0];
    const compareDef = INDICATORS.find((i) => i.key === compareIndicatorKey) ?? INDICATORS[0];

    const overviewTrend = MONTHS_PT.map((m) => ({
      short: m.short,
      a: monthlySum(m.value, year, trendIndicatorKey),
      b: monthlySum(m.value, year - 1, trendIndicatorKey),
    }));

    const overviewCompareItems = buildUnitOrCompanyItems(
      (uId) => getUnitVal(compareIndicatorKey, uId),
      (v) =>
        `${formatIndicatorValue(v, compareIndicatorKey)}${
          compareDef.unitLabel === 'ha' ? ' ha' : ''
        }`,
    );

    const overviewChartH = 72;
    drawDualLineChartCard(doc, marginX, cursorY, halfW, overviewChartH, {
      title: `Evolução Histórica Anual (${year} vs ${year - 1}) · ${trendDef.code} ${trendDef.label}`,
      subtitle:
        trendDef.aggregation === 'snapshot'
          ? 'Valor absoluto existente em cada mês (não acumulado no ano)'
          : 'Comparativo mensal dentro do escopo selecionado',
      seriesAName: String(year),
      seriesBName: String(year - 1),
      data: overviewTrend,
      isDecimal: trendDef.isDecimal,
    });

    drawHorizontalBarsCard(doc, marginX + halfW + 4, cursorY, halfW, overviewChartH, {
      title: `Comparativo entre ${showCompanyGrouping ? 'Companhias' : 'Unidades'} · ${compareDef.code} ${compareDef.label}`,
      subtitle: `${periodLabel}${
        compareDef.aggregation === 'snapshot' ? ' · Últ. competência (não somado)' : ''
      }`,
      items: overviewCompareItems,
    });

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.2);
    doc.setTextColor(...SLATE_500);
    doc.text(
      'Nas páginas seguintes constam a tabela consolidada dos 33 indicadores e os dashboards analíticos individuais das 5 seções (P3, FAUNA, SETEC, GEA e P1).',
      marginX,
      cursorY + overviewChartH + 5,
    );

    // Page 2: Full 33-Indicator Consolidated Table
    doc.addPage();
    let tableY = drawSectionBanner(doc, marginX, 12, contentW, {
      title: 'Tabela Analítica Consolidada — 33 Indicadores',
      subtitle: `${scopeLabel} · ${periodLabel}`,
      rightMetric: `${rows.length} indicadores`,
    });
    renderSectionRowsTable(rows, tableY);

    // Pages 3..7: All 5 Section Dashboards!
    const allSections: IndicatorSection[] = ['P3', 'FAUNA', 'SETEC', 'GEA', 'P1'];
    for (const sec of allSections) {
      doc.addPage();
      renderSectionDashboard(sec, 12, sec === 'P1');
    }
    cursorY = getLastY(doc, 185) + 6;
  }

  // Competence Notes (if any)
  const notesReports = reports
    .filter((r) => r.notes && r.notes.trim().length > 0)
    .slice()
    .sort((a, b) => b.year - a.year || b.month - a.month || a.unitId.localeCompare(b.unitId));

  if (notesReports.length > 0) {
    if (cursorY > pageHeight - 40 || !activeSection) {
      doc.addPage();
      cursorY = 14;
    }
    cursorY = drawSectionBanner(doc, marginX, cursorY, contentW, {
      title: 'Observações e Ressalvas das Competências',
      subtitle: `${periodLabel} · Notas registradas pelas unidades`,
      rightMetric: `${notesReports.length} registro(s)`,
    });
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 15 },
      head: [['Unidade', 'Competência', 'Responsável', 'Observações e Ressalvas']],
      body: notesReports.map((r) => {
        const u = units.find((unit) => unit.id === r.unitId);
        const m = MONTHS_PT.find((mo) => mo.value === r.month);
        return [
          `${u?.name ?? r.unitId} (${u?.companyLabel ?? r.companyId})`,
          `${m?.short ?? r.month}/${r.year}${r.status === 'draft' ? ' (Rascunho)' : ''}`,
          r.updatedByName,
          r.notes.trim(),
        ];
      }),
      theme: 'grid',
      styles: {
        fontSize: 7.5,
        cellPadding: 2,
        textColor: [30, 41, 59],
        lineColor: SLATE_200,
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: SLATE_700,
        textColor: WHITE,
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 42, fontStyle: 'bold' },
        1: { cellWidth: 28 },
        2: { cellWidth: 45 },
      },
    });
  }

  // Page numbers & signature footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...SLATE_300);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 11, pageWidth - marginX, pageHeight - 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_500);
    doc.text(
      `SIGEA — 2º BPMA · ${scopeLabel} · ${periodLabel}`,
      marginX,
      pageHeight - 6.5,
    );
    doc.text(
      `Emitido por ${profile.rank} ${profile.fullName}   |   Página ${p} de ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 6.5,
      { align: 'right' },
    );
  }

  const sectionSlug = activeSection ? `_${activeSection}` : '_Completo';
  const fileName = `2BPMA_Boletim${sectionSlug}_${year}_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(fileName);
}
