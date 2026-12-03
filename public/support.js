const form = document.getElementById("supportForm");
const statusEl = document.getElementById("supStatus");
const submitBtn = document.getElementById("supSubmit");

if (form && statusEl && submitBtn) {
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("supName").value.trim();
    const email = document.getElementById("supEmail").value.trim();
    const topic = document.getElementById("supTopic").value.trim();
    const message = document.getElementById("supMessage").value.trim();

    statusEl.className = "status";
    statusEl.textContent = "";
    submitBtn.disabled = true;

    try {
      const res = await fetch("/api/worker/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, topic, message }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "No se pudo enviar la consulta.");
      }
      statusEl.className = "status ok";
      statusEl.textContent = "✅ Consulta enviada correctamente. Te responderemos lo antes posible a tu correo.";
      form.reset();
    } catch (err) {
      statusEl.className = "status err";
      statusEl.textContent = `❌ ${err instanceof Error ? err.message : String(err)} (También puedes escribir a blancadum@gmail.com)`;
    } finally {
      submitBtn.disabled = false;
    }
  });
}
