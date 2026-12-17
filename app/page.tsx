'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';

interface Ride {
  id: number;
  name: string;
  is_open: boolean;
  wait_time: number;
  last_updated: string;
  status?: string;
  forceOpenWithoutQueue?: boolean;
}

interface Land {
  id: number;
  name: string;
  rides: Ride[];
}

// Gedeeltelijke woorden (kleine letters) waarbij bij opening "OPEN" wordt getoond
// Alles in deze lijst wordt automatisch NIET meegenomen in de gemiddelde wachttijd
const OPEN_WITHOUT_QUEUE_KEYWORDS = [
  'anton pieck plein',
  'anton pieckplein',
  'archipel',
  'droomvlucht vr',
  'single rider',
  'single-rider',
  'diorama',
  'efteling museum',
  'kindervreugd',
  'kleuterhof',
  'rupsbaan',
  'gladde piste',
  'nest!',
  'sprookjesbos',
  'vermolenmolen',
  'volk van laaf',
];

// Attracties die volledig uit de lijst worden weggefilterd
const EXCLUDED_KEYWORDS = [
  'badhuys',
];

// Officiële all-time gemiddelde wachttijden (in minuten) volgens Queue-Times.com/parks/160/stats
const TYPICAL_WAIT_TIMES: Record<string, number> = {
  'danse macabre': 30,
  'de vliegende hollander': 28,
  'joris en de draak': 28,
  'ravenring': 20,
  'baron 1898': 26,
  'symbolica': 26,
  'stoomtrein ruigrijk': 24,
  'droomvlucht': 22,
  'stoomtrein marerijk': 22,
  'python': 19,
  'pirana': 18,
  'piraña': 18,
  'de oude tufferbaan': 13,
  'oude tufferbaan': 13,
  'hooghmoed': 16,
  'gondoletta': 15,
  'monorail': 15,
  'carnaval festival': 14,
  'max & moritz': 14,
  'vogel rok': 14,
  'fata morgana': 12,
  'halve maen': 12,
  'fabula': 11,
  'kinderspoor': 11,
  'stoomcarrousel': 10,
  'villa volta': 10,
  'sirocco': 8,
  'de zes zwanen': 8,
  'pagode': 6,
};

function cleanText(text: string): string {
  return text.toLowerCase().replace(/[-–—_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeRideName(rawName: string): string {
  const cleaned = cleanText(rawName);

  if (cleaned.includes('fairytale forest')) return 'Sprookjesbos';
  if (cleaned.includes('six swans')) return 'De zes zwanen';
  if (cleaned.includes('volkvanlaaf') || cleaned.includes('volk van laaf')) return 'Volk van Laaf';
  if (cleaned.includes('ravenring')) return 'Ravenring';
  if (cleaned.includes('rupsbaancirquepapillon') || cleaned.includes('rupsbaan cirque papillon')) {
    return 'Rupsbaan Cirque Papillon';
  }
  if (cleaned.includes('schaatsbaandegladdepiste') || cleaned.includes('schaatsbaan de gladde piste')) {
    return 'Schaatsbaan De Gladde Piste';
  }

  return rawName.trim();
}

function isExcludedName(rawName: string): boolean {
  const cleaned = cleanText(rawName);
  return EXCLUDED_KEYWORDS.some((keyword) => cleaned.includes(cleanText(keyword)));
}

function isAntonPieckLand(landName: string): boolean {
  const cleaned = cleanText(landName);
  return cleaned.includes('anton pieck plein') || cleaned.includes('anton pieckplein');
}

function isOpenWithoutQueue(ride: Ride): boolean {
  if (ride.forceOpenWithoutQueue) return true;
  const cleaned = cleanText(ride.name);
  return OPEN_WITHOUT_QUEUE_KEYWORDS.some((keyword) => cleaned.includes(cleanText(keyword)));
}

function isInMaintenanceToday(ride: Ride, maintenanceToday: string[]): boolean {
  // Zodra een attractie open is met een wachttijd (> 0 min) of OPEN-status, krijgt dat altijd voorrang
  if (ride.is_open && (ride.wait_time || 0) > 0) return false;
  if (ride.is_open && isOpenWithoutQueue(ride)) return false;

  const rawStatus = (ride.status || '').toLowerCase();
  if (
    rawStatus.includes('refurbishment') ||
    rawStatus.includes('maintenance') ||
    rawStatus.includes('onderhoud')
  ) {
    return true;
  }

  const rideCleaned = cleanText(ride.name);
  return maintenanceToday.some((mName) => {
    const mCleaned = cleanText(mName);
    return rideCleaned.includes(mCleaned) || mCleaned.includes(rideCleaned);
  });
}

function getTypicalWaitTime(rideName: string): number | null {
  const cleaned = cleanText(rideName);
  for (const [key, minutes] of Object.entries(TYPICAL_WAIT_TIMES)) {
    if (cleaned.includes(cleanText(key))) {
      return minutes;
    }
  }
  return null;
}

// 0 = attractie met wachttijd in minuten
// 1 = OPEN (zonder wachttijd)
// 2 = niet open / storing / onderhoud / gesloten
function getSortTier(ride: Ride, maintenanceToday: string[]): number {
  const rawStatus = (ride.status || '').toLowerCase();
  const isClosedOrDown =
    !ride.is_open ||
    rawStatus.includes('closed') ||
    rawStatus.includes('down') ||
    rawStatus.includes('storing') ||
    isInMaintenanceToday(ride, maintenanceToday);

  if (isClosedOrDown) return 2;
  if (isOpenWithoutQueue(ride)) return 1;
  return 0;
}

export default function Home() {
  const [selectedPark, setSelectedPark] = useState<string | null>(null);
  const [lands, setLands] = useState<Land[]>([]);
  const [maintenanceToday, setMaintenanceToday] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  // Filter- en sorteerstaten (standaard langste wachttijd eerst, alle rijken)
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedLandId, setSelectedLandId] = useState<number | 'all'>('all');
  const [onlyOpen, setOnlyOpen] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'longest' | 'shortest' | 'land'>('longest');

  const fetchEftelingData = useCallback(async (isBackgroundRefresh = false) => {
    if (!isBackgroundRefresh) {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await fetch(`/api/efteling?t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('Fout bij laden');
      const data = await res.json();

      setMaintenanceToday(Array.isArray(data.maintenanceToday) ? data.maintenanceToday : []);

      // 1. Bestaande rijken opschonen; Anton Pieck Plein-attracties bewaren en markeren als altijd OPEN
      const rawLands: Land[] = data.lands || [];
      const baseLands: Land[] = [];
      const antonPieckRides: Ride[] = [];

      for (const land of rawLands) {
        const cleanedRides = (land.rides || [])
          .filter((ride) => !isExcludedName(ride.name))
          .map((ride) => ({
            ...ride,
            name: normalizeRideName(ride.name),
            ...(isAntonPieckLand(land.name) ? { forceOpenWithoutQueue: true } : {}),
          }));

        if (isAntonPieckLand(land.name)) {
          antonPieckRides.push(...cleanedRides);
        } else {
          baseLands.push({ ...land, rides: cleanedRides });
        }
      }

      // Attracties uit Anton Pieck Plein toevoegen aan Marerijk (zonder eigen categorie-chip)
      if (antonPieckRides.length > 0) {
        const marerijk = baseLands.find((l) => cleanText(l.name).includes('marerijk'));
        if (marerijk) {
          for (const ride of antonPieckRides) {
            if (!marerijk.rides.some((r) => r.id === ride.id)) {
              marerijk.rides.push(ride);
            }
          }
        } else {
          baseLands.push({
            id: 9998,
            name: 'Overige attracties',
            rides: antonPieckRides,
          });
        }
      }

      // 2. Losse attracties zonder rijk (data.rides, zoals Ravenring) ophalen
      const uncategorizedRides: Ride[] = (data.rides || [])
        .filter((ride: Ride) => !isExcludedName(ride.name))
        .map((ride: Ride) => ({
          ...ride,
          name: normalizeRideName(ride.name),
        }));

      const extraRidesForOther: Ride[] = [];

      for (const ride of uncategorizedRides) {
        if (cleanText(ride.name).includes('ravenring')) {
          const marerijk = baseLands.find((l) => cleanText(l.name).includes('marerijk'));
          if (marerijk && !marerijk.rides.some((r) => r.id === ride.id)) {
            marerijk.rides.push(ride);
          } else if (!marerijk) {
            extraRidesForOther.push(ride);
          }
        } else {
          extraRidesForOther.push(ride);
        }
      }

      if (extraRidesForOther.length > 0) {
        const existingOther = baseLands.find((l) => l.name === 'Overige attracties');
        if (existingOther) {
          existingOther.rides.push(...extraRidesForOther);
        } else {
          baseLands.push({
            id: 9999,
            name: 'Overige attracties',
            rides: extraRidesForOther,
          });
        }
      }

      setLands(baseLands.filter((land) => land.rides.length > 0));
      setLastUpdated(
        new Date().toLocaleTimeString('nl-NL', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    } catch (err) {
      if (!isBackgroundRefresh) {
        setError('Kon de live Efteling wachttijden nu niet ophalen.');
      }
    } finally {
      if (!isBackgroundRefresh) {
        setLoading(false);
      }
    }
  }, []);

  // Direct laden bij openen + elke 20 seconden automatisch verversen op de achtergrond
  useEffect(() => {
    if (selectedPark !== 'efteling') return;

    fetchEftelingData(false);

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchEftelingData(true);
      }
    }, 20000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchEftelingData(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [selectedPark, fetchEftelingData]);

  // Live Park Statistieken berekenen
  // Alle geopende attracties met wachtrij (vanaf 0 min) tellen mee; alles met OPEN is uitgesloten
  const stats = useMemo(() => {
    const allRides = lands.flatMap((land) => land.rides);
    const openRides = allRides.filter((ride) => ride.is_open);
    const queuedOpenRides = openRides.filter((ride) => !isOpenWithoutQueue(ride));

    const totalWait = queuedOpenRides.reduce((sum, ride) => sum + (ride.wait_time || 0), 0);
    const avgWait = queuedOpenRides.length > 0 ? Math.round(totalWait / queuedOpenRides.length) : 0;

    // Zoek de attractie die het verst onder zijn officiële Queue-Times gemiddelde zit
    let quieterDeal: { ride: Ride; typicalWait: number; diff: number } | null = null;
    for (const ride of queuedOpenRides) {
      const typicalWait = getTypicalWaitTime(ride.name);
      if (typicalWait !== null) {
        const diff = typicalWait - ride.wait_time;
        if (diff >= 4 && (!quieterDeal || diff > quieterDeal.diff)) {
          quieterDeal = { ride, typicalWait, diff };
        }
      }
    }

    return {
      totalCount: allRides.length,
      openCount: openRides.length,
      avgWait,
      quieterDeal,
    };
  }, [lands]);

  // Aantallen per rijk op basis van actieve zoekopdracht en "Alleen open"-filter
  const landChips = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const chips = lands.map((land) => {
      const count = land.rides.filter((ride) => {
        const matchesSearch = ride.name.toLowerCase().includes(query);
        const matchesOpen = onlyOpen ? ride.is_open : true;
        return matchesSearch && matchesOpen;
      }).length;

      return {
        id: land.id,
        name: land.name,
        count,
      };
    });

    const totalMatching = chips.reduce((sum, chip) => sum + chip.count, 0);

    return {
      totalMatching,
      items: chips,
    };
  }, [lands, searchQuery, onlyOpen]);

  // Gefilterde attracties (zoekterm + "Alleen open" + gekozen rijk)
  const filteredLands = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return lands
      .filter((land) => selectedLandId === 'all' || land.id === selectedLandId)
      .map((land) => {
        const matchingRides = land.rides.filter((ride) => {
          const matchesSearch = ride.name.toLowerCase().includes(query);
          const matchesOpen = onlyOpen ? ride.is_open : true;
          return matchesSearch && matchesOpen;
        });
        return { ...land, rides: matchingRides };
      })
      .filter((land) => land.rides.length > 0);
  }, [lands, searchQuery, onlyOpen, selectedLandId]);

  // Gesorteerde platte lijst:
  // 1) Wachttijden in minuten (hoog -> laag of laag -> hoog)
  // 2) OPEN (zonder wachttijd)
  // 3) Gesloten / storing / onderhoud helemaal onderaan
  const sortedFlatRides = useMemo(() => {
    const ridesWithLand = filteredLands.flatMap((land) =>
      land.rides.map((ride) => ({ ...ride, landName: land.name }))
    );

    return ridesWithLand.sort((a, b) => {
      const tierA = getSortTier(a, maintenanceToday);
      const tierB = getSortTier(b, maintenanceToday);
      if (tierA !== tierB) return tierA - tierB;

      if (tierA === 0 && tierB === 0) {
        const waitA = a.wait_time || 0;
        const waitB = b.wait_time || 0;
        if (sortBy === 'shortest') return waitA - waitB;
        return waitB - waitA;
      }

      return a.name.localeCompare(b.name, 'nl');
    });
  }, [filteredLands, sortBy, maintenanceToday]);

  // Helper om het juiste strakke vierkante tijd- of statusblok te bouwen (allemaal exact w-20 h-14)
  const renderStatusBlock = (ride: Ride) => {
    const rawStatus = (ride.status || '').toLowerCase();

    if (rawStatus.includes('down') || rawStatus.includes('storing')) {
      return (
        <div className="w-20 h-14 rounded-lg bg-[#FAF1E8] border border-[#E5C9AE] flex flex-col items-center justify-center shrink-0">
          <span className="w-2 h-2 rounded-xs bg-[#C86D2D] mb-1"></span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#96531E]">Storing</span>
        </div>
      );
    }

    if (isInMaintenanceToday(ride, maintenanceToday)) {
      return (
        <div className="w-20 h-14 rounded-lg bg-[#EDF2F7] border border-[#C3D2E3] flex flex-col items-center justify-center shrink-0">
          <span className="w-2 h-2 rounded-xs bg-[#4C729B] mb-1"></span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#3B5B7E]">Onderhoud</span>
        </div>
      );
    }

    if (!ride.is_open || rawStatus.includes('closed')) {
      return (
        <div className="w-20 h-14 rounded-lg bg-[#F7EDED] border border-[#DFC5C5] flex flex-col items-center justify-center shrink-0">
          <span className="w-2 h-2 rounded-xs bg-[#A85D5D] mb-1"></span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#854646]">Gesloten</span>
        </div>
      );
    }

    if (isOpenWithoutQueue(ride)) {
      return (
        <div className="w-20 h-14 rounded-lg bg-emerald-950 text-amber-50 border border-emerald-800 shadow-xs flex flex-col items-center justify-center shrink-0">
          <span className="w-2 h-2 rounded-full bg-amber-400 mb-1"></span>
          <span className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
            OPEN
          </span>
        </div>
      );
    }

    return (
      <div className="w-20 h-14 rounded-lg bg-emerald-950 text-amber-50 border border-emerald-800 shadow-xs flex flex-col items-center justify-center shrink-0">
        <span className="text-xl font-extrabold leading-none tracking-tight text-amber-400">
          {ride.wait_time}
        </span>
        <span className="text-[10px] font-semibold uppercase tracking-widest text-emerald-200/80 mt-1">
          min
        </span>
      </div>
    );
  };

  return (
    <main className="min-h-screen bg-[#F6F4EF] text-stone-800">
      {/* Bovenbalk */}
      <header className="bg-emerald-950 text-amber-50 py-4 px-4 shadow-md border-b-2 border-amber-500/80">
        <div className="max-w-5xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-4">
            <img
              src="/logo.jpeg"
              alt="WachtWijzer Logo"
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border border-amber-500/50 shadow-sm shrink-0"
            />
            <div>
              <h1
                style={{ fontFamily: 'var(--font-cinzel), serif' }}
                className="text-2xl sm:text-4xl font-bold tracking-wide text-amber-400"
              >
                WachtWijzer
              </h1>
              <p className="text-xs sm:text-sm text-emerald-200/85 mt-0.5">
                Slimme wachttijden & statistieken
              </p>
            </div>
          </div>
          {selectedPark && (
            <button
              onClick={() => setSelectedPark(null)}
              className="bg-emerald-900 hover:bg-emerald-800 border border-emerald-700 text-amber-50 px-4 py-2 rounded-lg text-sm font-medium transition cursor-pointer"
            >
              ← Parken
            </button>
          )}
        </div>
      </header>

      <div className="max-w-5xl mx-auto p-4 sm:p-6">
        {/* WELKOMSTSCHERM */}
        {!selectedPark && (
          <div className="mt-6">
            <div className="bg-white rounded-xl p-8 shadow-xs border border-stone-200/80 mb-8 flex flex-col sm:flex-row items-start sm:items-center gap-6">
              <img
                src="/logo.jpeg"
                alt="WachtWijzer Embleem"
                className="w-20 h-20 rounded-2xl object-cover border-2 border-amber-500/40 shadow-sm shrink-0"
              />
              <div>
                <h2
                  style={{ fontFamily: 'var(--font-cinzel), serif' }}
                  className="text-2xl font-bold text-emerald-950 mb-2"
                >
                  Welkom bij WachtWijzer
                </h2>
                <p className="text-stone-600 max-w-2xl">
                  Bekijk live hoe lang je moet wachten bij jouw favoriete attracties, ontdek rustige momenten en plan je dag slim. Kies hieronder een park om te starten.
                </p>
              </div>
            </div>

            <h3 className="text-sm font-bold uppercase tracking-wider text-stone-500 mb-4">Beschikbare parken</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
              {/* Efteling Vakje */}
              <button
                onClick={() => setSelectedPark('efteling')}
                className="group text-left bg-white rounded-xl p-6 shadow-xs hover:shadow-md border border-stone-200 hover:border-emerald-800 transition-all cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div
                    style={{ fontFamily: 'var(--font-cinzel), serif' }}
                    className="w-11 h-11 rounded-lg bg-emerald-950 text-amber-400 flex items-center justify-center text-xl font-bold mb-4"
                  >
                    E
                  </div>
                  <h4
                    style={{ fontFamily: 'var(--font-cinzel), serif' }}
                    className="text-xl font-bold text-stone-900 mb-1"
                  >
                    Efteling
                  </h4>
                  <p className="text-sm text-stone-500">Kaatsheuvel • Live wachttijden</p>
                </div>
                <div className="mt-6 pt-4 border-t border-stone-100 text-sm font-semibold text-emerald-900 group-hover:text-amber-600 flex items-center justify-between">
                  <span>Open overzicht</span>
                  <span>→</span>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* EFTELING LIVE OVERZICHT */}
        {selectedPark === 'efteling' && (
          <div>
            {/* Titelbalk + Verversen */}
            <div className="flex flex-wrap justify-between items-center gap-4 mb-5 bg-white p-4 rounded-xl border border-stone-200/80 shadow-xs">
              <div>
                <h2
                  style={{ fontFamily: 'var(--font-cinzel), serif' }}
                  className="text-2xl sm:text-3xl font-bold text-emerald-950"
                >
                  Efteling
                </h2>
                {lastUpdated && (
                  <p className="text-xs text-stone-500 mt-0.5 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block"></span>
                    <span>Live • Bijgewerkt om {lastUpdated}</span>
                  </p>
                )}
              </div>
              <button
                onClick={() => fetchEftelingData(false)}
                disabled={loading}
                className="bg-emerald-950 hover:bg-emerald-900 disabled:opacity-50 text-amber-400 font-semibold px-4 py-2 rounded-lg text-sm transition cursor-pointer"
              >
                {loading ? 'Laden...' : '↻ Nu verversen'}
              </button>
            </div>

            {error && (
              <div className="bg-red-50 text-red-800 p-4 rounded-xl border border-red-200 mb-6 text-sm">
                {error}
              </div>
            )}

            {loading && lands.length === 0 ? (
              <div className="text-center py-12 text-stone-500">Wachttijden ophalen...</div>
            ) : (
              <>
                {/* 3 LIVE STATISTIEK-TEGELS */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                  {/* Tegel 1: Gemiddelde wachttijd */}
                  <div className="bg-emerald-950 text-amber-50 rounded-xl p-5 border border-emerald-800 shadow-xs flex flex-col justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-200/80">
                      Gemiddelde wachttijd
                    </span>
                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="text-3xl font-extrabold text-amber-400">{stats.avgWait}</span>
                      <span className="text-sm font-semibold text-emerald-200/90">minuten</span>
                    </div>
                  </div>

                  {/* Tegel 2: Rustiger dan normaal */}
                  <div className="bg-white rounded-xl p-5 border border-stone-200/90 shadow-xs flex flex-col justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-stone-400">
                      Rustiger dan normaal
                    </span>
                    {stats.quieterDeal ? (
                      <div className="mt-2">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-bold text-stone-900 truncate">
                            {stats.quieterDeal.ride.name}
                          </span>
                          <span className="px-2.5 py-1 rounded-md bg-emerald-950 text-amber-400 border border-emerald-800 text-xs font-extrabold shrink-0">
                            {stats.quieterDeal.ride.wait_time} min
                          </span>
                        </div>
                        <p className="text-xs text-emerald-800 font-medium mt-1">
                          Normaal ~{stats.quieterDeal.typicalWait} min (-{stats.quieterDeal.diff} min)
                        </p>
                      </div>
                    ) : (
                      <p className="mt-2 text-sm font-medium text-stone-500">
                        Geen opvallende dalers nu
                      </p>
                    )}
                  </div>

                  {/* Tegel 3: Geopende attracties */}
                  <div className="bg-white rounded-xl p-5 border border-stone-200/90 shadow-xs flex flex-col justify-between">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-bold uppercase tracking-wider text-stone-400">
                        Attracties open
                      </span>
                      <span className="text-xs font-bold text-emerald-900">
                        {stats.totalCount > 0 ? Math.round((stats.openCount / stats.totalCount) * 100) : 0}%
                      </span>
                    </div>
                    <div className="mt-2">
                      <div className="flex items-baseline gap-1.5 mb-2">
                        <span className="text-2xl font-extrabold text-stone-900">{stats.openCount}</span>
                        <span className="text-sm text-stone-500">van de {stats.totalCount} open</span>
                      </div>
                      <div className="w-full h-2 bg-stone-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-800 rounded-full transition-all duration-500"
                          style={{
                            width: `${stats.totalCount > 0 ? (stats.openCount / stats.totalCount) * 100 : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* ZOEK- EN FILTERBALK + RIJK-CHIPS */}
                <div className="bg-white p-4 rounded-xl border border-stone-200/90 shadow-xs mb-6 space-y-3.5">
                  <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                    {/* Zoekveld */}
                    <div className="relative flex-1">
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Zoek een attractie (bijv. Baron, Symbolica)..."
                        className="w-full pl-3.5 pr-8 py-2 rounded-lg border border-stone-300 bg-stone-50 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-emerald-800 focus:bg-white transition"
                      />
                      {searchQuery && (
                        <button
                          onClick={() => setSearchQuery('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs font-bold cursor-pointer"
                          aria-label="Wis zoekopdracht"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    {/* Sortering & Open-filter */}
                    <div className="flex flex-wrap items-center gap-2.5">
                      <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as 'longest' | 'shortest' | 'land')}
                        className="px-3 py-2 rounded-lg border border-stone-300 bg-stone-50 text-sm font-medium text-stone-800 focus:outline-none focus:border-emerald-800 cursor-pointer"
                      >
                        <option value="longest">Langste wachttijd eerst</option>
                        <option value="shortest">Kortste wachttijd eerst</option>
                        <option value="land">Groepeer op rijk</option>
                      </select>

                      <button
                        onClick={() => setOnlyOpen(!onlyOpen)}
                        className={`px-3.5 py-2 rounded-lg text-sm font-semibold border transition cursor-pointer ${
                          onlyOpen
                            ? 'bg-emerald-950 text-amber-400 border-emerald-950'
                            : 'bg-stone-50 text-stone-700 border-stone-300 hover:border-stone-400'
                        }`}
                      >
                        {onlyOpen ? '✓ Alleen open' : 'Alleen open'}
                      </button>
                    </div>
                  </div>

                  {/* Rijk-chips: vloeiend swipen op mobiel, netjes naast elkaar op desktop */}
                  <div className="flex items-center gap-2 overflow-x-auto sm:overflow-visible sm:flex-wrap touch-pan-x pb-1 sm:pb-0 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    <button
                      onClick={() => setSelectedLandId('all')}
                      className={`shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition cursor-pointer flex items-center gap-1.5 ${
                        selectedLandId === 'all'
                          ? 'bg-emerald-950 text-amber-400 border-emerald-950 shadow-2xs'
                          : 'bg-[#F6F4EF] text-stone-700 border-stone-200 hover:border-emerald-800/40'
                      }`}
                    >
                      <span>Alle rijken</span>
                      <span
                        className={`text-[11px] px-1.5 py-0.2 rounded-full ${
                          selectedLandId === 'all'
                            ? 'bg-emerald-900 text-amber-300'
                            : 'bg-white text-stone-500'
                        }`}
                      >
                        {landChips.totalMatching}
                      </span>
                    </button>

                    {landChips.items.map((chip) => {
                      const isActive = selectedLandId === chip.id;
                      return (
                        <button
                          key={chip.id}
                          onClick={() => setSelectedLandId(isActive ? 'all' : chip.id)}
                          className={`shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition cursor-pointer flex items-center gap-1.5 ${
                            isActive
                              ? 'bg-emerald-950 text-amber-400 border-emerald-950 shadow-2xs'
                              : chip.count === 0
                              ? 'bg-[#FAF8F5] text-stone-400 border-stone-200/70'
                              : 'bg-[#F6F4EF] text-stone-700 border-stone-200 hover:border-emerald-800/40'
                          }`}
                        >
                          <span>{chip.name}</span>
                          <span
                            className={`text-[11px] px-1.5 py-0.2 rounded-full ${
                              isActive
                                ? 'bg-emerald-900 text-amber-300'
                                : 'bg-white text-stone-500'
                            }`}
                          >
                            {chip.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* ATTRACTIELIJST */}
                {filteredLands.length === 0 ? (
                  <div className="bg-white rounded-xl p-10 text-center border border-stone-200/80 text-stone-500">
                    Geen attracties gevonden met deze filters.
                  </div>
                ) : sortBy === 'land' ? (
                  <div className="space-y-8">
                    {filteredLands.map((land) => {
                      const orderedLandRides = [...land.rides].sort((a, b) => {
                        const tierA = getSortTier(a, maintenanceToday);
                        const tierB = getSortTier(b, maintenanceToday);
                        if (tierA !== tierB) return tierA - tierB;
                        if (tierA === 0 && tierB === 0) {
                          return (b.wait_time || 0) - (a.wait_time || 0);
                        }
                        return a.name.localeCompare(b.name, 'nl');
                      });

                      return (
                        <section key={land.id}>
                          <div className="flex items-center gap-3 mb-3">
                            <h3
                              style={{ fontFamily: 'var(--font-cinzel), serif' }}
                              className="text-xl font-bold text-emerald-950"
                            >
                              {land.name}
                            </h3>
                            <span className="text-xs font-medium text-stone-400">
                              {orderedLandRides.length} attracties
                            </span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {orderedLandRides.map((ride) => (
                              <div
                                key={ride.id}
                                className={`flex justify-between items-center gap-4 p-3.5 rounded-xl border transition ${
                                  ride.is_open
                                    ? 'bg-white border-stone-200/90 shadow-2xs hover:border-emerald-800/40'
                                    : 'bg-[#FAF8F5] border-stone-200/60'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p
                                    className={`font-semibold truncate ${
                                      ride.is_open ? 'text-stone-900' : 'text-stone-600'
                                    }`}
                                  >
                                    {ride.name}
                                  </p>
                                </div>

                                {renderStatusBlock(ride)}
                              </div>
                            ))}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {sortedFlatRides.map((ride) => (
                      <div
                        key={ride.id}
                        className={`flex justify-between items-center gap-4 p-3.5 rounded-xl border transition ${
                          ride.is_open
                            ? 'bg-white border-stone-200/90 shadow-2xs hover:border-emerald-800/40'
                            : 'bg-[#FAF8F5] border-stone-200/60'
                        }`}
                      >
                        <div className="min-w-0">
                          <p
                            className={`font-semibold truncate ${
                              ride.is_open ? 'text-stone-900' : 'text-stone-600'
                            }`}
                          >
                            {ride.name}
                          </p>
                          {selectedLandId === 'all' && (
                            <p className="text-xs text-stone-400 mt-0.5">{ride.landName}</p>
                          )}
                        </div>

                        {renderStatusBlock(ride)}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Bronvermelding */}
      <footer className="text-center py-8 text-xs text-stone-400">
        WachtWijzer • Data via{' '}
        <a
          href="https://queue-times.com"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-stone-600"
        >
          Queue-Times.com
        </a>
      </footer>
    </main>
  );
}