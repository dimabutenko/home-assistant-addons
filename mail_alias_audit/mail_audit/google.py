"""Google API access: Directory (users and their aliases) and Gmail (message headers only). Needs the service-account key."""
from google.oauth2 import service_account
from googleapiclient.discovery import build

DIR_SCOPE = "https://www.googleapis.com/auth/admin.directory.user.readonly"
GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly"
RETRIES = 3


class Google:
    def __init__(self, key_info, admin):
        self.key_info, self.admin = key_info, admin

    def _service(self, name, version, scope, subject):
        creds = service_account.Credentials.from_service_account_info(self.key_info, scopes=[scope], subject=subject)
        return build(name, version, credentials=creds, cache_discovery=False)

    def users(self, old_domain):
        """[(primary_email, [aliases on old_domain])] of active users that have at least one."""
        d = self._service("admin", "directory_v1", DIR_SCOPE, self.admin)
        out, token = [], None
        suffix = "@" + old_domain.lower()
        while True:
            r = d.users().list(customer="my_customer", maxResults=200, pageToken=token, projection="basic") \
                .execute(num_retries=RETRIES)
            for u in r.get("users", []):
                if u.get("suspended"):
                    continue
                al = sorted({a.lower() for a in u.get("aliases", []) if a.lower().endswith(suffix)})
                if al:
                    out.append((u["primaryEmail"].lower(), al))
            token = r.get("nextPageToken")
            if not token:
                return sorted(out)

    def mailbox(self, user):
        return Mailbox(self._service("gmail", "v1", GMAIL_SCOPE, user))


class Mailbox:
    def __init__(self, svc):
        self.svc = svc

    def ids(self, query, spam_trash=False):
        """Ids of messages matching a Gmail query (spam and trash only with spam_trash=True; Gmail excludes them by default)."""
        token = None
        while True:
            r = self.svc.users().messages().list(userId="me", q=query, maxResults=500, pageToken=token,
                                                  includeSpamTrash=spam_trash) \
                .execute(num_retries=RETRIES)
            for m in r.get("messages", []):
                yield m["id"]
            token = r.get("nextPageToken")
            if not token:
                return

    def headers(self, msg_id, names):
        """Only format=metadata with the named headers: message bodies are never requested."""
        return self.svc.users().messages().get(userId="me", id=msg_id, format="metadata", metadataHeaders=names) \
            .execute(num_retries=RETRIES)
