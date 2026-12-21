const pageVersion = new URL(document.currentScript.src).searchParams.get("v");
function refreshVersion(response) {
  const running = response.headers.get("X-Vanessa-Version");
  if (!running || !pageVersion || running === pageVersion || running === "updating") return false;
  location.reload();
  return true;
}

async function clipboardText(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const field = document.createElement("textarea");
  field.style.position = "fixed";
  field.style.opacity = "0";
  field.value = text;
  (document.querySelector("dialog[open]") || document.body).append(field);
  try {
    field.select();
    if (!document.execCommand("copy")) throw Error();
  } finally {
    field.remove();
  }
}
