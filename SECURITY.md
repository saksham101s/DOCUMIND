# Security

Please don't open a public issue for a vulnerability. Report it privately
through GitHub's [private vulnerability reporting](https://github.com/saksham101s/DOCUMIND/security/advisories/new),
or email sakshamupreti101@gmail.com. You'll get a reply within a few days.

## How user data is protected

- Every API route checks that the signed-in user owns the document, workspace or chat.
- Uploaded files live in a private storage bucket and are served only through
  short-lived signed URLs, after an ownership check.
- Uploads are checked for size, type and file signature.
- Internal error details never reach the client.
- Document text is passed to the model as untrusted content.

If you deploy it yourself, keep the storage bucket private and the Supabase
service-role key server-side.
