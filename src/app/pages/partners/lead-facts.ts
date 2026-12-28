import { Lead } from '../../services/crm-state.service';

export interface LeadFactBlock { title: string; rows: { label: string; value: string; href?: string; dot?: string }[] }

/** The read-only blocks of a lead's Info tab, shared by the list drawer and the lead page. Labels are translation keys. */
export function buildLeadFacts(lead: Lead, unassigned: string, created: string, modified: string): LeadFactBlock[] {
  const c = lead.contacts?.[0], co = lead.company, camp = lead.campaigns?.[0];
  const address = [co?.address, co?.city, co?.country].filter(Boolean).join(', ');
  // A lead reloaded from the server carries these on itself and has no contact entry.
  const email = c?.email || lead.email || '', phone = c?.phone || lead.phone || '';
  return [
    { title: 'nx.p.d.basic', rows: [
      { label: 'nx.p.l.name', value: lead.name }, { label: 'nx.p.col.company', value: lead.companyName },
      { label: 'nx.p.l.salesperson', value: lead.assignedSalesperson || unassigned }, { label: 'nx.p.d.salesTeam', value: lead.salesTeam ?? '' },
      { label: 'nx.col.email', value: email, href: email ? 'mailto:' + email : undefined }, { label: 'nx.p.phone', value: phone },
      ...(c?.website ? [{ label: 'nx.p.d.website', value: c.website, href: c.website }] : []), ...(c?.linkedin ? [{ label: 'nx.p.d.linkedin', value: c.linkedin, href: c.linkedin }] : []),
    ] },
    { title: 'nx.p.d.attribution', rows: [{ label: 'nx.p.l.brand', value: lead.brandName ?? '', dot: lead.brandColor }, { label: 'nx.p.l.businessType', value: lead.businessTypeName ?? '' }] },
    { title: 'nx.p.l.companyInfo', rows: [
      { label: 'nx.p.l.industry', value: co?.industry ?? '' }, { label: 'nx.p.l.size', value: co?.size ?? '' }, { label: 'nx.p.d.revenue', value: co?.annualRevenue ?? '' },
      { label: 'nx.p.d.offices', value: co?.officesCount != null ? String(co.officesCount) : '' }, { label: 'nx.p.d.address', value: address },
    ] },
    { title: 'nx.p.d.originBlock', rows: [
      { label: 'nx.p.col.origin', value: lead.origin || camp?.source || '' }, { label: 'nx.p.d.campaign', value: camp?.campaign ?? '' },
      ...(camp?.referralPartner ? [{ label: 'nx.p.d.referral', value: camp.referralPartner }] : []), ...(camp?.tradeShow ? [{ label: 'nx.p.d.tradeShow', value: camp.tradeShow }] : []),
    ] },
    { title: 'nx.p.d.stakeholders', rows: [
      { label: 'nx.p.d.decisionMaker', value: lead.decisionMaker ?? '' }, { label: 'nx.p.d.influencer', value: lead.influencer ?? '' },
      { label: 'nx.p.d.financeContact', value: lead.financeContact ?? '' }, { label: 'nx.p.d.technicalContact', value: lead.technicalContact ?? '' },
    ] },
    { title: 'nx.p.d.audit', rows: [{ label: 'nx.col.created', value: created }, { label: 'nx.p.d.modified', value: modified }] },
  ];
}
