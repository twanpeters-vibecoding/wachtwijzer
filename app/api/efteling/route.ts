import { NextResponse } from 'next/server';

export async function GET() {
  try {
    const response = await fetch('https://queue-times.com/parks/160/queue_times.json', {
      next: { revalidate: 60 }, // Ververst de data elke 60 seconden
    });

    if (!response.ok) {
      throw new Error('Kon de wachttijden niet ophalen');
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json(
      { error: 'Er ging iets mis bij het ophalen van de live data.' },
      { status: 500 }
    );
  }
}