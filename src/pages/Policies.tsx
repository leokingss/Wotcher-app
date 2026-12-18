import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronRight, FileText, Lock, Users, ShieldCheck } from "lucide-react";
import { OPERATOR, POLICIES, POLICIES_UPDATED, policyBySlug, type PolicySlug } from "@/lib/policies";

const ICONS: Record<PolicySlug, typeof FileText> = {
  terms: FileText,
  privacy: Lock,
  guidelines: Users,
  protection: ShieldCheck,
};

const URL_RE = /(https?:\/\/[^\s)]+)/g;
const withLinks = (text: string) =>
  text.split(URL_RE).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">
        {part}
      </a>
    ) : (
      part
    ),
  );

const BackButton = ({ to }: { to?: string }) => {
  const navigate = useNavigate();
  return (
    <button
      onClick={() => (to ? navigate(to) : navigate(-1))}
      className="neo-button-icon p-2 mb-4"
      aria-label="Back"
    >
      <ArrowLeft className="w-5 h-5" />
    </button>
  );
};

const Contact = () => {
  const { legalName, contactEmail, governingLaw, appName } = OPERATOR;
  return (
    <section className="mt-10 pt-6 border-t border-border/40 space-y-2 text-sm text-muted-foreground">
      <h2 className="text-base font-semibold text-foreground">Contact</h2>
      {legalName && <p>{appName} is run by {legalName}.</p>}
      {contactEmail && (
        <p>
          Questions about these policies or your information:{" "}
          {contactEmail.includes("@") ? (
            <a href={`mailto:${contactEmail}`} className="text-primary underline underline-offset-2">{contactEmail}</a>
          ) : (
            <span className="text-foreground">{contactEmail}</span>
          )}
        </p>
      )}
      <p>To tell us about a member, post or item, use Report in the app. For a problem with an order, open a case from Orders.</p>
      {governingLaw && <p>These policies are governed by the law of {governingLaw}.</p>}
    </section>
  );
};

/** One page for all policies: without a slug it lists them, with one it shows that policy. */
const Policies = ({ slug }: { slug?: PolicySlug }) => {
  const policy = policyBySlug(slug);

  if (!policy) {
    return (
      <main className="min-h-screen pb-32 px-5 pt-6 max-w-xl mx-auto">
        <BackButton />
        <h1 className="text-2xl font-bold tracking-tight">Terms & policies</h1>
        <p className="text-sm text-muted-foreground mt-1 mb-6">
          How {OPERATOR.appName} works, what we expect of members and how we protect you.
        </p>
        <nav aria-label="Policies" className="space-y-3">
          {POLICIES.map((p) => {
            const Icon = ICONS[p.slug];
            return (
              <Link key={p.slug} to={p.path} className="flex items-center gap-3 py-2 group">
                <span className="neo-button-icon w-11 h-11 flex items-center justify-center flex-shrink-0">
                  <Icon className="w-5 h-5 text-primary" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold">{p.title}</span>
                  <span className="block text-xs text-muted-foreground">{p.summary}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
              </Link>
            );
          })}
        </nav>
        <Contact />
      </main>
    );
  }

  return (
    <main className="min-h-screen pb-32 px-5 pt-6 max-w-2xl mx-auto">
      <BackButton to="/policies" />
      <h1 className="text-2xl font-bold tracking-tight">{policy.title}</h1>
      <p className="text-sm text-muted-foreground mt-1">{policy.summary}</p>
      <p className="text-xs text-muted-foreground mt-1 mb-8">Last updated {POLICIES_UPDATED}</p>

      <article className="space-y-8">
        {policy.sections.map((s) => (
          <section key={s.heading} className="space-y-3">
            <h2 className="text-base font-semibold">{s.heading}</h2>
            {s.bullets && (
              <ul className="list-disc pl-5 space-y-2 text-sm leading-relaxed text-muted-foreground marker:text-primary">
                {s.bullets.map((b) => <li key={b}>{withLinks(b)}</li>)}
              </ul>
            )}
            {s.paragraphs?.map((p) => (
              <p key={p} className="text-sm leading-relaxed text-muted-foreground">{withLinks(p)}</p>
            ))}
          </section>
        ))}
      </article>

      <nav aria-label="Other policies" className="mt-10 pt-6 border-t border-border/40 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {POLICIES.filter((p) => p.slug !== policy.slug).map((p) => (
          <Link key={p.slug} to={p.path} className="text-primary underline underline-offset-2">{p.title}</Link>
        ))}
      </nav>
      <Contact />
    </main>
  );
};

export default Policies;
