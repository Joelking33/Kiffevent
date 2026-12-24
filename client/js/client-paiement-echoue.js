/* paiement-echoue.html — explication de l'échec et retour à la commande */
(async function () {
  "use strict";
  const q = new URLSearchParams(location.search), id = q.get("id") || "";
  const R = {
    EVENT_ENDED: "Cet événement est terminé : la vente de billets est fermée.",
    SOLD_OUT: "Il ne reste plus assez de billets pour votre sélection.",
    LIMIT: "Vous avez dépassé la limite de 10 billets par type.",
    PAYMENT_UNAVAILABLE: "Le paiement en ligne sera bientôt disponible.",
    EXPIRED: "Votre réservation a expiré. Recommencez votre commande.",
    TOO_MANY_PENDING: "Vous avez déjà plusieurs commandes en attente de paiement. Réessayez dans quelques minutes.",
    STORAGE: "Votre commande n'a pas pu être enregistrée sur cet appareil.",
    CANCELLED: "Vous avez annulé le paiement.",
    DECLINED: "Votre paiement a été refusé par l'opérateur."
  };
  document.getElementById("stReason").textContent = R[q.get("reason")] || "Votre paiement n'a pas pu être finalisé.";
  const retry = document.getElementById("stRetry");
  let ok = false;
  if (id) { try { ok = KiffAPI.isApi() ? !!(await ClientAPI.getEvent(id)) : !!KIFF.byId(id); } catch (_) { ok = false; } }
  if (ok && q.get("reason") !== "EVENT_ENDED") { retry.href = "commande.html?id=" + encodeURIComponent(id); retry.textContent = "Réessayer le paiement"; }
  else if (ok) { retry.href = "evenement.html?id=" + encodeURIComponent(id); retry.textContent = "Voir l'événement"; }
  else { retry.href = "evenements.html"; retry.textContent = "Voir les événements"; }
})();
