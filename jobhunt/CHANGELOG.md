# Changelog

## 0.3.1

- Runs `ghcr.io/dimabutenko/jobhunt:0.3.1`: better tailored resumes. All skill groups of your profile are kept and only reordered, each position prints its technologies, and the "Skills" label is no longer repeated. Wording copied from the vacancy into claims about you ("global teams", "high-load", "secure") is refused unless your profile says it. Resume and cover letter now use the stronger `gemini-3.6-flash` model until you choose another in Settings. Regenerate existing documents to get the new result.

## 0.3.0

- Runs `ghcr.io/dimabutenko/jobhunt:0.3.0`: two new job sources, Himalayas and Working Nomads. Enable them in Searches like the other feeds; no key is needed.

## 0.2.2

- Runs `ghcr.io/dimabutenko/jobhunt:0.2.2`: a cover letter for a vacancy that has a tailored resume. Review and edit it, copy the saved text or download it as a PDF, regenerate or delete it. Its model can be chosen in Settings (Cover letter stage).

## 0.2.1

- Runs `ghcr.io/dimabutenko/jobhunt:0.2.1`: when a vacancy is missing a requirement you can confirm that you have it before the resume is built, regenerate a prepared resume, and turn on an automatic resume run when you approve a vacancy (Settings).

## 0.2.0

- Runs `ghcr.io/dimabutenko/jobhunt:0.2.0`: tailored resume for approved vacancies (prepare, review, edit) and PDF download. The first PDF render on a Raspberry Pi can take a few seconds.

## 0.1.2

- Runs `ghcr.io/dimabutenko/jobhunt:0.1.2`: the interface is English only for now, the language menu is hidden.

## 0.1.1

- Runs `ghcr.io/dimabutenko/jobhunt:0.1.1`: resume import keeps the technologies of each position, turns PDF
  ligatures into plain letters and asks for an ISO country code. Re-import the resume to get the technologies.

## 0.1.0

- First add-on release: runs `ghcr.io/dimabutenko/jobhunt:0.1.0` (amd64, aarch64) as an ingress panel for all Home
  Assistant users, signed in as the Home Assistant user, data in the add-on's `/data`.
