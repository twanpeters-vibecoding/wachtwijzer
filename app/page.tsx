'use client';

import { useState, useEffect, useMemo } from 'react';

interface Ride {
  id: number;
  name: string;
  is_open: boolean;
  wait_time: number;
  last_updated: string;
  status?: string;
}

interface Land {
  id: number;
  name: string;
  rides: Ride[];
}

export default function Home() {
  const [selectedPark, setSelectedPark] = useState<string | null>(null);
  const [lands, setLands] = useState<Land[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  // Filter- en sorteerstaten
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [onlyOpen, setOnlyOpen] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'land' | 'shortest' | 'longest'>('land');

  const fetchEftelingData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/efteling');
      if (!res.ok) throw new Error('Fout bij laden');
      const data = await res.json();
      setLands(data.lands || []);
      setLastUpdated(new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }));
    } catch (err) {
      setError('Kon de live Efteling wachttijden nu niet ophalen.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedPark === 'efteling') {
      fetchEftelingData();
    }
  }, [selectedPark]);

  // Live Park Statistieken berekenen
  const stats = useMemo(() => {
    const allRides = lands.flatMap((land) => land.rides);
    const openRides = allRides.filter((ride) => ride.is_open);

    const totalWait = openRides.reduce((sum, ride) => sum + (ride.wait_time || 0), 0);
    const avgWait = openRides.length > 0 ? Math.round(totalWait / openRides.length) : 0;

    let busiestRide: Ride | null = null;
    for (const ride of openRides) {
      if (!busiestRide || ride.wait_time > busiestRide.wait_time) {
        busiestRide = ride;
      }
    }

    return {
      totalCount: allRides.length,
      openCount: openRides.length,
      avgWait,
      busiestRide,
    };
  }, [lands]);

  // Gefilterde en gesorteerde attracties
  const filteredLands = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return lands
      .map((land) => {
        const matchingRides = land.rides.filter((ride) => {
          const matchesSearch = ride.name.toLowerCase().includes(query);
          const matchesOpen = onlyOpen ? ride.is_open : true;
          return matchesSearch && matchesOpen;
        });
        return { ...land, rides: matchingRides };
      })
      .filter((land) => land.rides.length > 0);
  }, [lands, searchQuery, onlyOpen]);

  // Platte lijst voor wanneer er gesorteerd wordt op wachttijd (kortste/langste)
  const sortedFlatRides = useMemo(() => {
    const ridesWithLand = filteredLands.flatMap((land) =>
      land.rides.map((ride) => ({ ...ride, landName: land.name }))
    );

    return ridesWithLand.sort((a, b) => {
      if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
      if (sortBy === 'shortest') return a.wait_time - b.wait_time;
      if (sortBy === 'longest') return b.wait_time - a.wait_time;
      return 0;
    });
  }, [filteredLands, sortBy]);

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

    if (rawStatus.includes('refurbishment') || rawStatus.includes('maintenance') || rawStatus.includes('onderhoud')) {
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
                  <p className="text-xs text-stone-500 mt-0.5">Bijgewerkt om {lastUpdated}</p>
                )}
              </div>
              <button
                onClick={fetchEftelingData}
                disabled={loading}
                className="bg-emerald-950 hover:bg-emerald-900 disabled:opacity-50 text-amber-400 font-semibold px-4 py-2 rounded-lg text-sm transition cursor-pointer"
              >
                {loading ? 'Laden...' : '↻ Verversen'}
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

                  {/* Tegel 2: Drukste attractie */}
                  <div className="bg-white rounded-xl p-5 border border-stone-200/90 shadow-xs flex flex-col justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-stone-400">
                      Drukste attractie nu
                    </span>
                    {stats.busiestRide && stats.busiestRide.wait_time > 0 ? (
                      <div className="mt-2 flex items-center justify-between gap-3">
                        <span className="font-bold text-stone-900 truncate">
                          {stats.busiestRide.name}
                        </span>
                        <span className="px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-900 text-xs font-extrabold shrink-0">
                          {stats.busiestRide.wait_time} min
                        </span>
                      </div>
                    ) : (
                      <p className="mt-2 text-sm font-medium text-stone-500">Geen wachttijden actief</p>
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

                {/* ZOEK- EN FILTERBALK */}
                <div className="bg-white p-4 rounded-xl border border-stone-200/90 shadow-xs mb-6 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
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
                      onChange={(e) => setSortBy(e.target.value as 'land' | 'shortest' | 'longest')}
                      className="px-3 py-2 rounded-lg border border-stone-300 bg-stone-50 text-sm font-medium text-stone-800 focus:outline-none focus:border-emerald-800 cursor-pointer"
                    >
                      <option value="land">Groepeer op rijk</option>
                      <option value="shortest">Kortste wachttijd eerst</option>
                      <option value="longest">Langste wachttijd eerst</option>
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

                {/* ATTRACTIELIJST: OFWEL PER RIJK, OFWEL GESORTEERD OP TIJD */}
                {filteredLands.length === 0 ? (
                  <div className="bg-white rounded-xl p-10 text-center border border-stone-200/80 text-stone-500">
                    Geen attracties gevonden met deze filters.
                  </div>
                ) : sortBy === 'land' ? (
                  <div className="space-y-8">
                    {filteredLands.map((land) => (
                      <section key={land.id}>
                        <div className="flex items-center gap-3 mb-3">
                          <h3
                            style={{ fontFamily: 'var(--font-cinzel), serif' }}
                            className="text-xl font-bold text-emerald-950"
                          >
                            {land.name}
                          </h3>
                          <span className="text-xs font-medium text-stone-400">
                            {land.rides.length} attracties
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {land.rides.map((ride) => (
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
                    ))}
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
                          <p className="text-xs text-stone-400 mt-0.5">{ride.landName}</p>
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