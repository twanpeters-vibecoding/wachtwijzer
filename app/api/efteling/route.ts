import { NextResponse } from 'next/server';

interface MaintenanceCache {
  dayKey: string;
  rides: string[];
}

let cachedMaintenance: MaintenanceCache | null = null;

const DUTCH_MONTHS: Record<string, number> = {
  januari: 0,
  februari: 1,
  maart: 2,
  april: 3,
  mei: 4,
  juni: 5,
  juli: 6,
  augustus: 7,
  september: 8,
  oktober: 9,
  november: 10,
  december: 11,
};

const KNOWN_EFTELING_RIDES = [
  'Baron 1898',
  'Carnaval Festival',
  'Danse Macabre',
  'De Oude Tufferbaan',
  'De Vliegende Hollander',
  'De Zes Zwanen',
  'The Six Swans',
  'Diorama',
  'Droomvlucht',
  'Fabula',
  'Fata Morgana',
  'Gondoletta',
  'Halve Maen',
  'Hooghmoed',
  'Joris en de Draak',
  'Kinderspoor',
  'Max & Moritz',
  'Monorail',
  'Pagode',
  'Piraña',
  'Pirana',
  'Python',
  'Ravenring',
  'Rupsbaan Cirque Papillon',
  'Schaatsbaan De Gladde Piste',
  'Sirocco',
  'Sprookjesbos',
  'Stoomcarrousel',
  'Stoomtrein',
  'Symbolica',
  'Vermolenmolen',
  'Villa Volta',
  'Vogel Rok',
  'Volk van Laaf',
];

function getAmsterdamNow(): Date {
  const nlString = new Date().toLocaleString('en-US', { timeZone: 'Europe/Amsterdam' });
  return new Date(nlString);
}

function getDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function endOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999).getTime();
}

function parseDutchDate(
  dayStr: string,
  monthStr: string,
  yearStr: string | undefined,
  fallbackYear: number
): Date | null {
  const day = parseInt(dayStr, 10);
  const month = DUTCH_MONTHS[monthStr.toLowerCase()];
  if (!day || month === undefined) return null;
  const year = yearStr ? parseInt(yearStr, 10) : fallbackYear;
  return new Date(year, month, day);
}

// Controleert of een tekst zoals "t/m 18 december 2026" of "4 januari t/m 18 maart 2027" vandaag actief is
function isPeriodActiveToday(periodText: string, now: Date): boolean {
  const cleaned = periodText.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!cleaned) return false;

  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);
  const currentYear = now.getFullYear();

  // Patroon 1: "<startDag> [startMaand] t/m <eindDag> <eindMaand> [jaar]"
  const rangeMatch = cleaned.match(
    /(\d{1,2})(?:\s+([a-z]+))?\s+t\/m\s+(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?/i
  );
  if (rangeMatch) {
    const endYear = rangeMatch[5] ? parseInt(rangeMatch[5], 10) : currentYear;
    const startMonthStr = rangeMatch[2] || rangeMatch[4];
    const startDate = parseDutchDate(rangeMatch[1], startMonthStr, String(endYear), endYear);
    const endDate = parseDutchDate(rangeMatch[3], rangeMatch[4], String(endYear), endYear);

    if (startDate && endDate) {
      if (!rangeMatch[5] && startDate.getMonth() > endDate.getMonth()) {
        startDate.setFullYear(endYear - 1);
      }
      return todayEnd >= startOfDay(startDate) && todayStart <= endOfDay(endDate);
    }
  }

  // Patroon 2: "t/m <dag> <maand> [jaar]"
  const untilMatch = cleaned.match(/t\/m\s+(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?/i);
  if (untilMatch) {
    const endDate = parseDutchDate(untilMatch[1], untilMatch[2], untilMatch[3], currentYear);
    if (endDate) {
      return todayStart <= endOfDay(endDate);
    }
  }

  // Patroon 3: Enkele datum "<dag> <maand> [jaar]"
  const singleMatch = cleaned.match(/^(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?$/i);
  if (singleMatch) {
    const singleDate = parseDutchDate(singleMatch[1], singleMatch[2], singleMatch[3], currentYear);
    if (singleDate) {
      return todayEnd >= startOfDay(singleDate) && todayStart <= endOfDay(singleDate);
    }
  }

  return false;
}

function htmlToPlainText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/(p|div|li|tr|h1|h2|h3|h4|section|article|td|th)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

function parseMaintenanceFromHtml(html: string, now: Date): string[] {
  const activeRides = new Set<string>();
  const plainText = htmlToPlainText(html);
  const lines = plainText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  // Zoek per bekende attractie de eerstvolgende datumperiode in de tekst
  const lowerFull = plainText.toLowerCase();

  for (const rideName of KNOWN_EFTELING_RIDES) {
    const rideLower = rideName.toLowerCase();
    let searchFrom = 0;

    while (true) {
      const idx = lowerFull.indexOf(rideLower, searchFrom);
      if (idx === -1) break;

      const windowText = plainText.slice(idx, idx + 220);
      const dateMatch = windowText.match(
        /(?:(?:\d{1,2}(?:\s+[a-z]+)?\s+)?t\/m\s+\d{1,2}\s+[a-z]+(?:\s+\d{4})?|\b\d{1,2}\s+[a-z]+\s+\d{4}\b)/i
      );

      if (dateMatch && isPeriodActiveToday(dateMatch[0], now)) {
        activeRides.add(rideName);
        break;
      }

      searchFrom = idx + rideLower.length;
    }
  }

  // Extra check op losse regels met naam + datumperiode op dezelfde regel
  for (const line of lines) {
    for (const rideName of KNOWN_EFTELING_RIDES) {
      if (line.toLowerCase().includes(rideName.toLowerCase()) && isPeriodActiveToday(line, now)) {
        activeRides.add(rideName);
      }
    }
  }

  return Array.from(activeRides);
}

async function getMaintenanceRidesForToday(): Promise<string[]> {
  const now = getAmsterdamNow();
  const todayKey = getDayKey(now);

  if (cachedMaintenance && cachedMaintenance.dayKey === todayKey) {
    return cachedMaintenance.rides;
  }

  // Vóór 07:30 uur op een nieuwe dag nog niet vernieuwen als er al een eerdere lijst is
  if (cachedMaintenance && (now.getHours() < 7 || (now.getHours() === 7 && now.getMinutes() < 30))) {
    return cachedMaintenance.rides;
  }

  try {
    const res = await fetch('https://www.efteling.com/nl/park/informatie/in-onderhoud', {
      cache: 'no-store',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; WachtWijzer-App/1.0)',
        'Accept-Language': 'nl-NL,nl;q=0.9',
      },
    });

    if (!res.ok) {
      return cachedMaintenance?.rides ?? [];
    }

    const html = await res.text();
    const rides = parseMaintenanceFromHtml(html, now);

    cachedMaintenance = {
      dayKey: todayKey,
      rides,
    };

    return rides;
  } catch {
    return cachedMaintenance?.rides ?? [];
  }
}

export async function GET() {
  try {
    const [queueResponse, maintenanceToday] = await Promise.all([
      fetch('https://queue-times.com/parks/160/queue_times.json', {
        cache: 'no-store',
        headers: {
          'User-Agent': 'WachtWijzer-App',
        },
      }),
      getMaintenanceRidesForToday(),
    ]);

    if (!queueResponse.ok) {
      throw new Error(`Queue-Times API gaf foutcode ${queueResponse.status}`);
    }

    const data = await queueResponse.json();

    return NextResponse.json(
      {
        ...data,
        maintenanceToday,
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      }
    );
  } catch (error) {
    return NextResponse.json(
      { error: 'Kon live Efteling wachttijden niet ophalen' },
      { status: 500 }
    );
  }
}