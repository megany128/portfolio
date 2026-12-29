/*
  A page that only its owner may see cannot be asked for with a plain link:
  the admin token travels in a header (see admin-server). So such a page
  answers a request without the token with this small document, which asks
  again with the token from the admin page's sign-in and puts the answer in
  its place.
*/
export function adminShellResponse(): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>Admin — Megan Yap</title>
</head>
<body>
<p id="note" style="font: 14px/20px system-ui, sans-serif; margin: 24px;"></p>
<script>
(function () {
  var note = document.getElementById("note");
  var token = "";
  try { token = localStorage.getItem("admin_token") || ""; } catch (e) {}
  function signIn() {
    note.textContent = "Sign in first. ";
    var a = document.createElement("a");
    a.href = "/admin";
    a.textContent = "Open the admin page";
    note.appendChild(a);
  }
  if (!token) return signIn();
  fetch(location.href, { headers: { Authorization: "Bearer " + token }, cache: "no-store" })
    .then(function (res) {
      if (res.status === 401) return signIn();
      if (!res.ok) { note.textContent = "This page could not be loaded."; return; }
      return res.text().then(function (html) {
        document.open();
        document.write(html);
        document.close();
      });
    })
    .catch(function () { note.textContent = "This page could not be loaded."; });
})();
</script>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}
