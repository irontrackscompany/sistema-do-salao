import { NextResponse } from 'next/server';

export async function GET(request) {
  try {
    const requestUrl = new URL(request?.url || '');
    const rawNext = requestUrl.searchParams.get('next') || '/sistema';
    const nextPath = typeof rawNext === 'string' && rawNext.startsWith('/') ? rawNext : '/sistema';

    return NextResponse.redirect(new URL(nextPath, requestUrl.origin));
  } catch {
    try {
      const safeUrl = new URL('/sistema', 'http://localhost');
      return NextResponse.redirect(safeUrl);
    } catch {
      return NextResponse.redirect('/sistema');
    }
  }
}

