const paths={
  arrow:'<path d="M3 12h17m-7-7 7 7-7 7"/>',
  prev:'<path d="M21 12H4m7 7-7-7 7-7"/>',
  up:'<path d="M5 19 19 5M5 5h14v14"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  close:'<path d="M5 5l14 14M19 5 5 19"/>',
  menu:'<path d="M2 6h20M2 12h20M2 18h20"/>',
  plus:'<path d="M3 12h18M12 3v18"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  globe:'<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/>',
  cart:'<path d="M4 7h16l1 14H3L4 7Z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/>',
  pin:'<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/>',
  play:'<path d="M6 3.8a.8.8 0 0 1 1.2-.7l13 8.2a.8.8 0 0 1 0 1.4l-13 8.2a.8.8 0 0 1-1.2-.7Z" fill="currentColor" stroke="none"/>',
  date:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M7 14h2m3 0h2m-7 3h2"/>',
  clock:'<circle cx="12" cy="12" r="9.5"/><path d="M12 6v6l4 2"/>',
  book:'<path d="M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14"/>',
  YouTube:'<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M23.5 7.1c-.3-1.6-1.4-2.7-3-2.9A76 76 0 0 0 12 3.8a76 76 0 0 0-8.5.4c-1.6.2-2.7 1.3-3 2.9a29 29 0 0 0 0 9.8c.3 1.6 1.4 2.7 3 2.9a76 76 0 0 0 8.5.4 76 76 0 0 0 8.5-.4c1.6-.2 2.7-1.3 3-2.9a29 29 0 0 0 0-9.8ZM9.6 8.4v7.2l6.5-3.6Z"/>',
  Instagram:'<rect x="2.5" y="2.5" width="19" height="19" rx="5.5" stroke-width="2.2"/><circle cx="12" cy="12" r="4.6" stroke-width="2.1"/><circle cx="17.9" cy="6.1" r=".6" stroke-width="1.6" fill="currentColor"/>',
  TikTok:'<path stroke="none" fill="currentColor" d="M13.1 1.7h3.8c.3 3.2 2.4 5.2 5.3 5.5v3.9c-2-.1-3.7-.7-5.2-1.9v6.9a7.1 7.1 0 1 1-8-7.1h1.2v4.1a3.2 3.2 0 1 0 2.9 3.2Z"/>',
  Facebook:'<path stroke="none" fill="currentColor" d="M22.9 12A10.9 10.9 0 1 0 10.2 22.76v-7.61H7.45V12h2.75V9.6c0-2.73 1.63-4.25 4.1-4.25 1.2 0 2.45.22 2.45.22v2.68H15.4c-1.35 0-1.76.84-1.76 1.7V12h3.05l-.49 3.15h-2.56v7.62A10.91 10.91 0 0 0 22.9 12Z"/>'
}
export const icon=(name,size=21)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||paths.up)+'</svg>'

