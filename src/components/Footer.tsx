import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Cloud,
  Instagram,
  Linkedin,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Youtube,
} from 'lucide-react';
import { useEventData } from '../context/EventDataContext';
import { useAuth } from '../context/AuthContext';
import { BRAND_ASSETS, DEFAULT_SOCIAL_LINKS } from '../types';
import { sanitizeUrl } from '../utils/url';

export function Footer() {
  const { eventConfig } = useEventData();
  const { isAdmin } = useAuth();

  const instagramHref =
    sanitizeUrl(eventConfig.socialInstagram) || DEFAULT_SOCIAL_LINKS.instagram;
  const linkedinHref =
    sanitizeUrl(eventConfig.socialLinkedin) || DEFAULT_SOCIAL_LINKS.linkedin;
  const youtubeHref =
    sanitizeUrl(eventConfig.socialYoutube) || DEFAULT_SOCIAL_LINKS.youtube;
  const builderCenterHref =
    sanitizeUrl(eventConfig.socialBuilderCenter) || DEFAULT_SOCIAL_LINKS.builderCenter;

  const socials = [
    { label: 'Instagram', href: instagramHref, icon: Instagram },
    { label: 'LinkedIn', href: linkedinHref, icon: Linkedin },
    { label: 'YouTube', href: youtubeHref, icon: Youtube },
  ].filter((s) => Boolean(s.href));

  const adminHref = isAdmin ? '/admin/dashboard' : '/admin/login';
  const adminLabel = isAdmin ? 'Open Admin Dashboard' : 'Admin Panel';

  return (
    <footer className="border-t border-white/[0.08] bg-[#020203] text-zinc-400">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid gap-10 md:grid-cols-12">
          {/* Brand column */}
          <div className="md:col-span-5 space-y-4">
            <Link
              to="/"
              className="inline-flex items-center gap-3 text-base font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <img
                src={BRAND_ASSETS.logo}
                alt="AWS Student Builder Group logo"
                className="h-8 w-8 rounded-md object-cover border border-white/15"
                referrerPolicy="no-referrer"
              />
              <span>{eventConfig.title || 'AWS Student Builder Group'}</span>
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-zinc-400">
              {eventConfig.tagline || 'PromptPixel 2.0 · Amity University Patna'}
            </p>
            <p className="max-w-sm text-xs leading-relaxed text-zinc-500">
              Independent student-led community event. Not an official Amazon Web Services corporate
              website.
            </p>
          </div>

          {/* Navigation column */}
          <div className="md:col-span-3 space-y-3">
            <h2 className="text-sm font-semibold text-white">Event Pages</h2>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link to="/" className="hover:text-white transition-colors">
                  Home
                </Link>
              </li>
              <li>
                <Link to="/leaderboard" className="hover:text-white transition-colors">
                  Qualifier Standings
                </Link>
              </li>
              <li>
                <Link to="/teams" className="hover:text-white transition-colors">
                  Team Directory
                </Link>
              </li>
              <li>
                <Link to="/winners" className="hover:text-white transition-colors">
                  Winner Announcements
                </Link>
              </li>
              <li>
                <Link to="/services" className="hover:text-white transition-colors">
                  Workshops &amp; Activities
                </Link>
              </li>
              <li>
                <Link to="/suggestions" className="hover:text-white transition-colors">
                  Suggestion Box
                </Link>
              </li>
              <li>
                <Link to="/feedback" className="hover:text-white transition-colors">
                  Event Feedback
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact & Community Handles column */}
          <div className="md:col-span-4 space-y-3">
            <h2 className="text-sm font-semibold text-white">Connect &amp; Venue</h2>
            <ul className="space-y-2.5 text-sm">
              {eventConfig.venue && (
                <li className="flex items-start gap-2.5">
                  <MapPin className="h-4 w-4 text-zinc-500 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{eventConfig.venue}</span>
                </li>
              )}
              {eventConfig.contactEmail && (
                <li className="flex items-center gap-2.5">
                  <Mail className="h-4 w-4 text-zinc-500 shrink-0" aria-hidden="true" />
                  <a
                    href={`mailto:${eventConfig.contactEmail}`}
                    className="hover:text-white transition-colors break-all"
                  >
                    {eventConfig.contactEmail}
                  </a>
                </li>
              )}
              {eventConfig.contactPhone && (
                <li className="flex items-center gap-2.5">
                  <Phone className="h-4 w-4 text-zinc-500 shrink-0" aria-hidden="true" />
                  <span className="tabular-nums">{eventConfig.contactPhone}</span>
                </li>
              )}
            </ul>

            <div className="pt-3 flex flex-wrap items-center gap-2.5">
              {socials.map(({ label, href, icon: Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  title={label}
                  className="glass-nav-item inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium text-zinc-300 hover:text-white whitespace-nowrap"
                >
                  <Icon className="h-4 w-4 text-[#A855F7] shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </a>
              ))}
              {builderCenterHref && (
                <a
                  href={builderCenterHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="AWS Builder Centre"
                  className="glass-nav-item inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium text-zinc-200 hover:text-white whitespace-nowrap"
                >
                  <Cloud className="h-4 w-4 text-[#A855F7] shrink-0" aria-hidden="true" />
                  <span>AWS Builder Centre</span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Bottom bar with relocated Admin Panel button */}
        <div className="mt-12 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-t border-white/[0.08] pt-6 text-xs text-zinc-500">
          <p>© {new Date().getFullYear()} AWS Student Builder Group. All rights reserved.</p>
          <Link
            to={adminHref}
            className="glass-nav-item inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-zinc-200 hover:text-white whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
            {adminLabel}
          </Link>
        </div>
      </div>
    </footer>
  );
}
