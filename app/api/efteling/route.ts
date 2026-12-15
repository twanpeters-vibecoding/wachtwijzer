import { NextResponse } from 'next/server';

export async function GET() {
  try {
    const response = await fetch('https://queue-times.com/parks/160/queue_times.json', {
      cache: 'no-store',
      headers: {
        'User-Agent': 'WachtWijzer-App',
      },
    });

    if (!response.ok) {
      throw new Error(`Queue-Times API gaf foutcode ${response.status}`);
    }

    const data = await response.json();

    return NextResponse.json(data, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: 'Kon live Efteling wachttijden niet ophalen' },
      { status: 500 }
    );
  }
}