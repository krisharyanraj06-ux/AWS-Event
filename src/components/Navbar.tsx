import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { BRAND_ASSETS } from '../types';

export const PRIMARY_NAV_LINKS = [
  { to: '/leaderboard', label: 'Qualifiers' },
  { to: '/teams', label: 'Teams' },
  { to: '/winners', label: 'Winners' },
  { to: '/services', label: 'Activities' },
  { to: '/suggestions', label: 'Suggestions' },
] as const;

interface NavbarProps {
  floatingOnHero?: boolean;
}

export function Navbar({ floatingOnHero = false }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const headerTone =
    floatingOnHero && !scrolled && !mobileOpen
      ? 'border-b border-white/[0.06] bg-black/35 backdrop-blur-xl'
      : 'border-b border-white/[0.08] bg-[#040406]/85 backdrop-blur-xl';

  return (
    <header className={`fixed top-0 inset-x-0 z-40 transition-colors duration-200 ${headerTone}`}>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line Brand wordmark with uploaded logo */}
        <Link
          to="/"
          className="flex items-center gap-2.5 text-base font-bold tracking-tight text-white hover:text-white/90 transition-colors whitespace-nowrap shrink-0"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          <img
            src={BRAND_ASSETS.logo}
            alt="AWS Student Builder Group logo"
            className="h-7 w-7 rounded-md object-cover border border-white/15 shrink-0"
            referrerPolicy="no-referrer"
          />
          <span>AWS Student Builder Group</span>
        </Link>

        {/* Zone 2: 5 concise single-line text nav links (Admin Panel lives cleanly in bottom footer) */}
        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-7">
          {PRIMARY_NAV_LINKS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'text-white after:absolute after:inset-x-0 after:-bottom-[19px] after:h-[2px] after:bg-[#A855F7]'
                    : 'text-zinc-300 hover:text-white'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Zone 3: Primary public action + mobile menu toggle */}
        <div className="flex items-center gap-3 shrink-0">
          <Link
            to="/leaderboard"
            className="hidden lg:inline-flex items-center justify-center rounded-lg border border-purple-400/30 bg-purple-500/[0.1] backdrop-blur-md px-4 py-2 text-xs font-semibold text-purple-200 hover:border-[#A855F7] hover:bg-[#9333EA] hover:text-white transition-all duration-200 whitespace-nowrap shrink-0"
          >
            Live Standings
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            className="inline-flex lg:hidden h-10 w-10 items-center justify-center rounded-lg border border-white/12 bg-white/[0.04] backdrop-blur-md text-zinc-200 hover:bg-white/[0.1] hover:text-white transition-colors"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      {mobileOpen && (
        <nav
          id="mobile-nav-drawer"
          aria-label="Mobile navigation"
          className="lg:hidden border-t border-white/[0.08] bg-[#07070a]/95 backdrop-blur-xl px-4 py-4"
        >
          <div className="flex flex-col space-y-1">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `rounded-lg px-3 py-3 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-purple-500/15 text-[#C084FC]'
                    : 'text-zinc-200 hover:bg-white/[0.06] hover:text-white'
                }`
              }
            >
              Home
            </NavLink>
            {PRIMARY_NAV_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-3 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-purple-500/15 text-[#C084FC]'
                      : 'text-zinc-200 hover:bg-white/[0.06] hover:text-white'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            <NavLink
              to="/feedback"
              className={({ isActive }) =>
                `rounded-lg px-3 py-3 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-purple-500/15 text-[#C084FC]'
                    : 'text-zinc-200 hover:bg-white/[0.06] hover:text-white'
                }`
              }
            >
              Event Feedback
            </NavLink>
          </div>
        </nav>
      )}
    </header>
  );
}
