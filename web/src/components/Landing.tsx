import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  BadgeCheck,
  CircleDollarSign,
  ChevronRight,
  FileCheck2,
  Fingerprint,
  Hospital,
  LockKeyhole,
  Shield,
  ShieldAlert,
  Wallet,
} from 'lucide-react';

const Landing: React.FC = () => {
  const navigate = useNavigate();
  const [attackSimulated, setAttackSimulated] = useState(false);
  const [activeStage, setActiveStage] = useState(2);

  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  const stages = [
    { title: 'Insurer Setup', detail: 'Configure a policy and its coverage rules.', icon: Shield, path: '/portals?role=insurer' },
    { title: 'Hospital Discharge', detail: 'Select a verified provider and attest care.', icon: Hospital, path: '/portals?role=hospital' },
    { title: 'Patient ZK Claim', detail: 'Generate a proof locally without publishing diagnosis.', icon: LockKeyhole, path: '/verify' },
    { title: 'Cardano Settlement & Audit', detail: 'Release eligible funds and audit the public proof.', icon: CircleDollarSign, path: '/portals?role=auditor' },
  ];

  return (
    <div className="min-h-screen overflow-hidden bg-[#F8FAFC] text-[#0F172A]">
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 pb-20 pt-14 sm:px-8 lg:grid-cols-[1.08fr_.92fr] lg:gap-10 lg:pb-24 lg:pt-20">
        <div className="max-w-2xl">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-teal-200 bg-[#F0FDFA] px-3.5 py-2 text-xs font-semibold tracking-wide text-teal-800">
            <span className="h-2 w-2 rounded-full bg-[#0D9488]" />
            Sri Lanka PDPA Compliant <span className="text-teal-300">•</span> Cardano + Midnight Hybrid
          </div>
          <h1 className="max-w-2xl text-4xl font-bold leading-[1.08] tracking-[-0.04em] text-[#0F172A] sm:text-5xl lg:text-[3.55rem]">
            Instant Cashless Claims. <span className="text-[#0D9488]">Zero Medical Data Leaked.</span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-[#475569] sm:text-lg">
            Hospitals attest to care, patients prove eligibility privately, and insurers settle approved claims—with sensitive medical details kept off-chain.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <button onClick={() => navigate('/verify')} className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#0D9488] px-5 py-3 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-[#0F766E] active:scale-[0.98]">
              Launch Cashless Portal <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
            <button onClick={() => scrollTo('architecture')} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-5 py-3 text-sm font-semibold text-[#0F172A] transition duration-200 hover:bg-[#F1F5F9] active:scale-[0.98]">
              View Live ZK Architecture <ArrowDownRight className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-10 grid grid-cols-2 divide-x divide-y divide-[#E2E8F0] border-y border-[#E2E8F0] sm:grid-cols-4 sm:divide-y-0">
            {[
              ['0 Bytes', 'Diagnosis leaked'],
              ['< 5s', 'Cashless settlement'],
              ['100%', 'Double-claim blocked'],
              ['Dual-chain', 'Cardano + Midnight'],
            ].map(([value, label]) => (
              <div key={label} className="px-3 py-4 first:pl-0 sm:px-4">
                <p className="font-mono text-lg font-bold tabular-nums text-[#0F172A]">{value}</p>
                <p className="mt-1 text-[11px] leading-4 text-[#64748B]">{label}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-[570px] lg:ml-auto">
          <div className="absolute -inset-5 -z-10 rounded-[2rem] bg-teal-100/60 blur-2xl" />
          <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
              <div className="flex items-center gap-3"><div className="grid h-9 w-9 place-items-center rounded-lg bg-[#F0FDFA] text-[#0D9488]"><Fingerprint className="h-5 w-5" /></div><div><p className="text-sm font-semibold">Privacy Inspector</p><p className="text-xs text-[#64748B]">What stays private vs. what gets proven</p></div></div>
              <span className="rounded-full border border-teal-200 bg-[#F0FDFA] px-2.5 py-1 text-[11px] font-medium text-teal-800">LIVE PREVIEW</span>
            </div>
            <div className="p-5 sm:p-6">
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:p-5">
                <div className="mb-4 flex items-center justify-between"><div className="flex items-center gap-2 text-sm font-semibold"><LockKeyhole className="h-4 w-4 text-[#4338CA]" /> On Patient Device — Private</div><span className="rounded-full border border-indigo-200 bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-medium text-indigo-800">LOCAL ONLY</span></div>
                <div className="space-y-2.5">
                  <DataRow label="Diagnosis" value="J18.9 Pneumonia" tone="private" />
                  <DataRow label="Bill" value="LKR 125,000" tone="private" />
                  <DataRow label="Hospital Sig" value="Valid" tone="success" />
                </div>
              </div>
              <div className="relative flex h-14 items-center justify-center">
                <div className="absolute left-1/2 top-0 h-full -translate-x-1/2 border-l border-dashed border-indigo-300" />
                <div className="z-10 flex items-center gap-2 rounded-full border border-indigo-200 bg-white px-3 py-1.5 text-xs font-medium text-indigo-700 shadow-sm"><LockKeyhole className="h-3.5 w-3.5" /> ZK proof bridges private to public</div>
              </div>
              <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 sm:p-5">
                <div className="mb-4 flex items-center justify-between gap-3"><div><p className="text-sm font-semibold text-[#0F172A]">On-Chain Proof — Public</p><p className="mt-0.5 text-xs text-[#64748B]">Only the verification result is visible</p></div><span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold ${attackSimulated ? 'border-red-200 bg-[#FEF2F2] text-[#DC2626]' : 'border-teal-200 bg-[#F0FDFA] text-teal-800'}`}>{attackSimulated ? 'DUPLICATE BLOCKED' : 'VERIFIED'}</span></div>
                <div className="flex items-start gap-1 sm:gap-2">
                  <ProofNode icon={BadgeCheck} title="Eligibility" detail={attackSimulated ? 'Duplicate rejected' : 'Approved'} tone={attackSimulated ? 'danger' : 'success'} />
                  <ProofConnector />
                  <ProofNode icon={Fingerprint} title="Nullifier" detail={attackSimulated ? 'Already spent' : '0x9a4f…c81e'} tone={attackSimulated ? 'danger' : 'privacy'} />
                  <ProofConnector />
                  <ProofNode icon={CircleDollarSign} title="Escrow" detail={attackSimulated ? 'Not released' : 'Released'} tone={attackSimulated ? 'danger' : 'success'} />
                </div>
                <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-[#F8FAFC] px-3 py-2.5"><span className="flex items-center gap-2 text-xs font-medium text-[#475569]"><LockKeyhole className="h-4 w-4 text-[#4338CA]" /> Diagnosis</span><span className="rounded-md border border-indigo-200 bg-[#EEF2FF] px-2 py-1 text-[10px] font-semibold text-indigo-800">HIDDEN BY ZK PROOF</span></div>
              </div>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <div className="flex flex-1 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#475569]"><BadgeCheck className="h-4 w-4 shrink-0 text-[#0D9488]" /> Attestation valid · Private inputs retained locally</div>
                <button onClick={() => setAttackSimulated((value) => !value)} className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-semibold text-[#DC2626] transition hover:bg-red-100"><ShieldAlert className="h-4 w-4" />{attackSimulated ? 'Reset Attack Demo' : 'Simulate Double-Claim Attack'}</button>
              </div>
              {attackSimulated && <p className="mt-2 text-xs text-[#B91C1C]" role="status">Demo simulation only: the duplicate nullifier is shown as blocked. No transaction was submitted.</p>}
            </div>
          </div>
        </div>
      </section>

      <section id="architecture" className="border-y border-[#E2E8F0] bg-white px-5 py-16 sm:px-8 lg:py-20">
        <div className="mx-auto max-w-7xl">
          <div className="mb-8 max-w-2xl"><p className="text-xs font-bold uppercase tracking-[.16em] text-[#0D9488]">Hybrid architecture</p><h2 className="mt-3 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">Private by design. Settled on-chain.</h2><p className="mt-3 leading-6 text-[#475569]">Three coordinated layers keep clinical data private while making payment and eligibility auditable.</p></div>
          <div className="grid gap-4 lg:grid-cols-3 lg:grid-rows-2">
            <article className="rounded-2xl border border-indigo-200 bg-[#EEF2FF]/50 p-6 lg:col-span-2 lg:row-span-2 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4"><div><span className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-white px-3 py-1 text-xs font-semibold text-indigo-800"><LockKeyhole className="h-3.5 w-3.5" /> MIDNIGHT PRIVACY LAYER</span><h3 className="mt-5 text-2xl font-bold tracking-tight">Prove eligibility. Keep the diagnosis.</h3></div><div className="grid h-12 w-12 place-items-center rounded-xl bg-indigo-100 text-[#4338CA]"><Fingerprint className="h-6 w-6" /></div></div>
              <p className="mt-3 max-w-xl text-sm leading-6 text-[#475569]">Hospital Schnorr signatures bind care to a claim. A local proof server creates a zero-knowledge proof, while cross-insurer spent-nullifier checks prevent the same service from being claimed twice.</p>
              <div className="mt-6 rounded-xl border border-indigo-200 bg-white p-4 sm:p-5">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold text-[#0F172A]">Proof generation flow</p><p className="mt-0.5 text-xs text-[#64748B]">A local check produces a minimal public result</p></div><span className="rounded-full border border-indigo-200 bg-[#EEF2FF] px-2.5 py-1 font-mono text-[10px] font-medium text-indigo-800">localhost:6300</span></div>
                <div className="grid gap-3 sm:grid-cols-4">
                  <FlowStep number="01" title="Hospital signs" caption="Schnorr attestation" icon={Hospital} />
                  <FlowStep number="02" title="Proof generated" caption="On patient device" icon={LockKeyhole} />
                  <FlowStep number="03" title="Nullifier checked" caption={attackSimulated ? 'Duplicate blocked' : 'Cross-insurer check'} icon={Fingerprint} alert={attackSimulated} />
                  <FlowStep number="04" title="Escrow settles" caption="Diagnosis stays private" icon={CircleDollarSign} last />
                </div>
                <div className="mt-4 flex items-center gap-2 rounded-lg bg-[#F0FDFA] px-3 py-2 text-xs font-medium text-teal-900"><BadgeCheck className="h-4 w-4 shrink-0 text-[#0D9488]" /> Public result: claim valid <span className="text-teal-500">·</span> medical details remain private</div>
              </div>
            </article>
            <article className="flex flex-col justify-between rounded-2xl border border-blue-200 bg-[#EFF6FF] p-6 sm:p-7">
              <div><span className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white px-3 py-1 text-xs font-semibold text-blue-800"><FileCheck2 className="h-3.5 w-3.5" /> CARDANO CIP-68</span><h3 className="mt-4 text-xl font-bold tracking-tight">Policy NFT</h3><p className="mt-2 text-sm leading-6 text-[#475569]">Dynamic coverage limit updates with each settled claim.</p></div>
              <div className="mt-6 rounded-xl border border-blue-200 bg-white p-4"><div className="mb-2 flex items-center justify-between text-xs text-[#64748B]"><span>POLICY #SL-2048</span><span className="rounded-full bg-[#EFF6FF] px-2 py-0.5 font-medium text-blue-800">CIP-68 Active</span></div><div className="flex items-center justify-between gap-3 font-mono text-sm font-semibold tabular-nums"><span className="text-[#64748B] line-through">LKR 500,000</span><ChevronRight className="h-4 w-4 text-blue-500" /><span>LKR 375,000</span></div><div className="mt-3 h-1.5 overflow-hidden rounded-full bg-blue-100"><div className="h-full w-3/4 rounded-full bg-[#2563EB]" /></div></div>
            </article>
            <article className="flex flex-col justify-between rounded-2xl border border-teal-200 bg-[#F0FDFA] p-6 sm:p-7">
              <div><span className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-white px-3 py-1 text-xs font-semibold text-teal-800"><CircleDollarSign className="h-3.5 w-3.5" /> CARDANO AIKEN ESCROW</span><h3 className="mt-4 text-xl font-bold tracking-tight">Direct provider settlement</h3><p className="mt-2 text-sm leading-6 text-[#475569]">Approved funds release in tADA to the hospital wallet without manual discharge delays.</p></div>
              <div className="mt-6 flex items-center gap-3 rounded-xl border border-teal-200 bg-white p-4"><div className="grid h-9 w-9 place-items-center rounded-lg bg-[#F0FDFA] text-[#0D9488]"><Wallet className="h-4 w-4" /></div><div className="min-w-0 flex-1"><p className="text-xs text-[#64748B]">Hospital wallet · Escrow release</p><p className="mt-1 truncate font-mono text-sm font-semibold tabular-nums">125.00 tADA</p></div><span className="rounded-full border border-teal-200 bg-[#F0FDFA] px-2 py-1 text-[10px] font-semibold text-teal-800">PAID</span></div>
            </article>
          </div>
        </div>
      </section>

      <section id="roles" className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-20">
        <div className="mb-8 flex flex-col justify-between gap-3 sm:flex-row sm:items-end"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-[#0D9488]">One flow, four roles</p><h2 className="mt-3 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">A connected path from policy to payment.</h2></div><p className="max-w-md text-sm leading-6 text-[#475569]">Choose a stage to open its working portal. The claim and wallet routes preserve the existing integrations.</p></div>
        <div className="grid overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white md:grid-cols-4">
          {stages.map((stage, index) => {
            const Icon = stage.icon;
            return <button key={stage.title} onMouseEnter={() => setActiveStage(index)} onFocus={() => setActiveStage(index)} onClick={() => { setActiveStage(index); navigate(stage.path); }} className={`group relative min-h-[188px] border-b border-[#E2E8F0] p-5 text-left transition duration-200 last:border-b-0 hover:bg-[#F8FAFC] md:border-b-0 md:border-r md:last:border-r-0 md:before:absolute md:before:left-0 md:before:top-[2.15rem] md:before:h-px md:before:w-5 md:before:bg-[#CBD5E1] md:first:before:hidden ${activeStage === index ? 'bg-[#F0FDFA]' : ''}`}>
              <div className="flex items-center justify-between"><span className={`grid h-9 w-9 place-items-center rounded-full border text-sm font-bold ${activeStage === index ? 'border-teal-200 bg-white text-[#0D9488]' : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]'}`}>{index + 1}</span><Icon className={`h-5 w-5 ${activeStage === index ? 'text-[#0D9488]' : 'text-[#64748B]'}`} /></div>
              <h3 className="mt-5 text-sm font-bold">{stage.title}</h3><p className="mt-2 text-xs leading-5 text-[#64748B]">{stage.detail}</p><span className="absolute bottom-4 right-5 text-[#0D9488] opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100"><ArrowRight className="h-4 w-4" /></span>
            </button>;
          })}
        </div>
        <div className="mt-8 overflow-hidden rounded-xl border border-[#E2E8F0]">
          <div className="grid grid-cols-3 bg-[#F8FAFC] px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-[#64748B] sm:px-6"><span>Control point</span><span className="text-center">Traditional flow</span><span className="bg-[#F0FDFA] text-center text-teal-800">MediClaim ZK</span></div>
          {[
            ['Diagnosis sharing', 'Documents shared between parties', 'Private proof; diagnosis remains local'],
            ['Duplicate claims', 'Manual cross-insurer review', 'Nullifier checked across insurers'],
            ['Provider payment', 'Manual review and delayed release', 'Rule-based escrow settlement'],
          ].map(([label, traditional, zk]) => <div key={label} className="grid grid-cols-3 divide-x divide-[#E2E8F0] border-t border-[#E2E8F0] text-xs sm:text-sm"><span className="px-4 py-3 font-medium sm:px-6">{label}</span><span className="px-3 py-3 text-center text-[#64748B] sm:px-6">{traditional}</span><span className="bg-[#F0FDFA] px-3 py-3 text-center font-medium text-teal-900 sm:px-6">{zk}</span></div>)}
        </div>
      </section>

      <section id="audit" className="px-5 pb-16 sm:px-8 lg:pb-20">
        <div className="relative mx-auto max-w-7xl overflow-hidden rounded-2xl bg-[#0F172A] px-6 py-10 sm:px-10 sm:py-12">
          <div className="pointer-events-none absolute -right-20 -top-32 h-72 w-72 rounded-full bg-teal-400/20 blur-3xl" />
          <div className="relative flex flex-col justify-between gap-8 md:flex-row md:items-center"><div className="max-w-2xl"><span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[.14em] text-teal-300"><Activity className="h-4 w-4" /> Built for safer healthcare payments</span><h2 className="mt-4 text-3xl font-bold tracking-[-0.035em] text-white sm:text-4xl">Make the next claim private by default.</h2><p className="mt-3 max-w-xl text-sm leading-6 text-slate-300">Explore the cashless claim flow or inspect how the hybrid privacy and settlement layers fit together.</p></div><div className="flex flex-col gap-3 sm:flex-row"><button onClick={() => navigate('/verify')} className="group inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#0D9488] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#0F766E]">Launch Cashless Portal <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></button><button onClick={() => scrollTo('architecture')} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/20 bg-white/5 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10">View Architecture</button></div></div>
        </div>
        <footer className="mx-auto flex max-w-7xl flex-col gap-2 px-1 pt-6 text-xs text-[#64748B] sm:flex-row sm:items-center sm:justify-between"><span>© MediClaim ZK · Privacy-preserving healthcare infrastructure</span><span className="font-medium">Team UniKelaniya <span className="px-1 text-[#CBD5E1]">•</span> UniHack 2026 <span className="px-1 text-[#CBD5E1]">•</span> Apache 2.0 Open Source</span></footer>
      </section>
    </div>
  );
};

const DataRow = ({ label, value, tone = 'private' }: { label: string; value: string; tone?: 'private' | 'success' }) => (
  <div className="flex items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2.5"><span className="text-xs text-[#64748B]">{label}</span><span className={`font-mono text-xs font-medium tabular-nums ${tone === 'success' ? 'text-[#0D9488]' : 'text-[#0F172A]'}`}>{value}</span></div>
);

const ProofNode = ({ icon: Icon, title, detail, tone }: { icon: typeof BadgeCheck; title: string; detail: string; tone: 'success' | 'privacy' | 'danger' }) => {
  const styles = {
    success: 'border-teal-200 bg-[#F0FDFA] text-[#0D9488]',
    privacy: 'border-indigo-200 bg-[#EEF2FF] text-[#4338CA]',
    danger: 'border-red-200 bg-[#FEF2F2] text-[#DC2626]',
  };

  return <div className="flex min-w-0 flex-1 flex-col items-center text-center">
    <span className={`grid h-9 w-9 place-items-center rounded-full border ${styles[tone]}`}><Icon className="h-4 w-4" /></span>
    <span className="mt-1.5 text-[10px] font-semibold text-[#0F172A]">{title}</span>
    <span className="mt-0.5 max-w-full break-words font-mono text-[9px] leading-4 text-[#64748B]">{detail}</span>
  </div>;
};

const ProofConnector = () => <span className="mt-4 shrink-0 text-slate-300"><ArrowRight className="h-4 w-4" /></span>;

const FlowStep = ({ number, title, caption, icon: Icon, alert = false, last = false }: { number: string; title: string; caption: string; icon: typeof Hospital; alert?: boolean; last?: boolean }) => (
  <div className={`relative rounded-lg border p-3 ${alert ? 'border-red-200 bg-[#FEF2F2]' : 'border-[#E2E8F0] bg-[#F8FAFC]'}`}>
    {!last && <ArrowRight className="absolute -right-[13px] top-1/2 z-10 hidden h-5 w-5 -translate-y-1/2 rounded-full bg-white p-0.5 text-[#94A3B8] sm:block" />}
    <div className="flex items-center justify-between"><span className="font-mono text-[10px] font-semibold text-[#94A3B8]">{number}</span><Icon className={`h-4 w-4 ${alert ? 'text-[#DC2626]' : 'text-[#0D9488]'}`} /></div>
    <p className="mt-3 text-xs font-semibold text-[#0F172A]">{title}</p>
    <p className={`mt-1 text-[10px] leading-4 ${alert ? 'text-[#DC2626]' : 'text-[#64748B]'}`}>{caption}</p>
  </div>
);

export default Landing;