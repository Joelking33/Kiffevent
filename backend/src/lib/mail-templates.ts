import { config } from "../config.js";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const fcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n).replace(/\u202f|\u00a0/g, " ")} FCFA`;
const dt = (d: Date) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Abidjan" }).format(d);

/** Habillage commun : HTML simple, sans image distante ni script, compatible avec tous les clients mail. Toutes les valeurs dynamiques sont échappées. */
function layout(title: string, body: string[], cta?: { label: string; url: string }) {
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f3f6fb;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:14px;overflow:hidden">
<tr><td style="background:#1b9bf0;padding:18px 24px;color:#fff;font-size:20px;font-weight:700">KiffEvent</td></tr>
<tr><td style="padding:24px"><h1 style="font-size:20px;margin:0 0 14px">${esc(title)}</h1>
${body.map((p) => `<p style="font-size:15px;line-height:1.55;margin:0 0 12px">${p}</p>`).join("")}
${cta ? `<p style="margin:20px 0 4px"><a href="${esc(cta.url)}" style="background:#1b9bf0;color:#fff;text-decoration:none;padding:11px 20px;border-radius:9px;font-weight:700;display:inline-block">${esc(cta.label)}</a></p>` : ""}
</td></tr><tr><td style="padding:14px 24px;background:#f8fafc;font-size:12px;color:#64748b">Message automatique de KiffEvent. Ne partagez jamais vos codes avec personne : KiffEvent ne vous les demandera jamais.</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${title}\n\n${body.map((p) => p.replace(/<[^>]+>/g, "")).join("\n\n")}${cta ? `\n\n${cta.label} : ${cta.url}` : ""}\n\n— KiffEvent`;
  return { html, text };
}
const front = (path: string) => `${config.FRONT_URL.replace(/\/$/, "")}${path}`;

export const T = {
  welcome: (name: string, role: "CLIENT" | "ORGANIZER") => ({ subject: "Bienvenue sur KiffEvent",
    ...layout(`Bienvenue ${name.split(" ")[0]} !`, [role === "ORGANIZER" ? "Votre compte organisateur est créé. Vous pouvez préparer votre premier événement ; il sera visible après validation par notre équipe." : "Votre compte est créé. Découvrez les événements près de chez vous et réservez vos billets en quelques clics."], { label: "Ouvrir KiffEvent", url: front(role === "ORGANIZER" ? "/organisateur/" : "/client/evenements.html") }) }),
  resetCode: (code: string) => ({ subject: "KiffEvent — code de réinitialisation",
    ...layout("Réinitialisation du mot de passe", [`Votre code : <strong style="font-size:22px;letter-spacing:4px">${esc(code)}</strong>`, "Il est valable 15 minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe reste inchangé."]) }),
  orderConfirmed: (o: { number: string; total: number; eventTitle: string; startsAt: Date; place: string; tickets: number }) => ({ subject: `Vos billets — ${o.number}`,
    ...layout("Commande confirmée", [`Merci ! Votre commande <strong>${esc(o.number)}</strong> est confirmée.`, `<strong>${esc(o.eventTitle)}</strong><br>${esc(dt(o.startsAt))}<br>${esc(o.place)}`, `${o.tickets} billet(s) — total payé : <strong>${esc(fcfa(o.total))}</strong>.`, "Vos billets et leur QR code sont dans votre compte. Présentez le QR code à l'entrée."], { label: "Voir mes billets", url: front("/client/mes-billets.html") }) }),
  withdrawalPaid: (amount: number, method: string) => ({ subject: "Votre retrait a été versé",
    ...layout("Retrait versé", [`Votre demande de retrait de <strong>${esc(fcfa(amount))}</strong> a été versée via ${esc(method)}.`], { label: "Voir mes finances", url: front("/organisateur/") }) }),
  withdrawalRejected: (amount: number) => ({ subject: "Votre demande de retrait a été refusée",
    ...layout("Retrait refusé", [`Votre demande de retrait de <strong>${esc(fcfa(amount))}</strong> a été refusée. Le montant reste disponible dans votre solde. Contactez le support pour en connaître la raison.`]) }),
  refundDecision: (ok: boolean, ticket: string, note?: string | null) => ({ subject: ok ? "Remboursement accepté" : "Remboursement refusé",
    ...layout(ok ? "Remboursement accepté" : "Remboursement refusé", [ok ? `Votre demande pour le billet <strong>${esc(ticket)}</strong> est acceptée. Le remboursement sera effectué sur le moyen de paiement utilisé.` : `Votre demande pour le billet <strong>${esc(ticket)}</strong> a été refusée.${note ? `<br>Motif : ${esc(note)}` : ""}`]) }),
  eventReview: (approved: boolean, title: string, reason?: string | null) => ({ subject: approved ? `Événement approuvé — ${title}` : `Événement refusé — ${title}`,
    ...layout(approved ? "Votre événement est en ligne" : "Votre événement n'a pas été validé", [approved ? `« ${esc(title)} » est approuvé et visible par le public.` : `« ${esc(title)} » n'a pas été validé.<br>Motif : ${esc(reason ?? "non précisé")}. Corrigez-le puis soumettez-le à nouveau.`], { label: "Ouvrir mon espace", url: front("/organisateur/") }) }),
  eventCancelled: (title: string) => ({ subject: `Événement annulé — ${title}`,
    ...layout("Événement annulé", [`L'événement « ${esc(title)} » a été annulé par l'organisateur. Votre billet est remboursé.`]) }),
  security: (what: string) => ({ subject: "Alerte de sécurité KiffEvent", ...layout("Alerte de sécurité", [esc(what), "Si ce n'était pas vous, changez immédiatement votre mot de passe."]) }),
};
