const pageVersion = new URL(document.currentScript.src).searchParams.get("v");
function refreshVersion(response) {
  const running = response.headers.get("X-Vanessa-Version");
  if (!running || !pageVersion || running === pageVersion || running === "updating") return false;
  location.reload();
  return true;
}
