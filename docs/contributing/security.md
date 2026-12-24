(security_reporting)=

# Reporting security issues

```{warning}
Ensure you are viewing our [latest security policy](https://docs.wagtail.org/en/latest/contributing/security.html).
```

```{note}
Please report security issues to [security@wagtail.org](mailto:security@wagtail.org) and not any other email. Alternatively, a reporter may submit the report [directly on GitHub](https://github.com/wagtail/wagtail/issues) if the severity is deemed less than HIGH, based on the criteria set out below.
```

If you believe you've found something in Wagtail which has security implications, we would like to hear about it. For HIGH severity issues as described below - where there would be a risk of widespread harm if the vulnerability were made public before a patch is available - please send a description of the issue via email to <security@wagtail.org>.
Mail sent to that address reaches a subset of the core team, who can forward security issues to other core team members for broader discussion if needed.

MEDIUM and LOW severity issues should preferably be opened as [public GitHub issues](https://github.com/wagtail/wagtail/issues), unless there is a strong reason for them to be handled privately. If you are unsure of the issue's severity level, please send a description of the issue via email to <security@wagtail.org> so that the security team can triage it appropriately.

Django security issues should be reported directly to the Django Project, following [Django's security policies](inv:django#internals/security).

## Severity levels

If a vulnerability meets any high-severity criterion, report it privately by email even if it also fits a moderate- or low-severity example.

HIGH severity vulnerabilities include:

- Remote code execution
- SQL injection
- Any other attacks that could lead to privilege escalation without any user interaction; either an unprivileged site visitor gaining access to the Wagtail admin interface, or from a user with existing admin access gaining administrator/superuser status
- Exposure of sensitive data to unprivileged site visitors
- Cross site scripting (XSS) by an unprivileged site visitor
- Loss of integrity (such as unauthorized modification of website content) initiated by an unprivileged site visitor

MODERATE severity vulnerabilities include:

- Cross site scripting (XSS) by a user with access to the Wagtail admin interface
- Cross site request forgery (CSRF)
- Broken authentication (such as an editor-level user being able to make changes outside the scope of their permissions)

LOW severity vulnerabilities include:

- Denial-of-service attacks
- Exposure of sensitive data to users with access to the Wagtail admin interface
- Issues requiring an uncommon configuration

The Wagtail security team will retain the authority to adjust severity levels based on the specific characteristics, context, and potential real-world impact of individual vulnerabilities. For example, a denial-of-service vulnerability that is exploitable by unauthenticated attackers on default Wagtail configurations, causing severe performance degradation or service unavailability, may be elevated to Moderate.

(how-security-reports-are-handled)=

## How reports are handled

Once you've submitted an issue via email, you should receive an acknowledgment from a member of the security team within 48 hours, and depending on the action to be taken, you may receive further followup emails. If the security team determines the severity to be MODERATE or LOW, they will open an issue on GitHub where it can be worked on collaboratively in public. HIGH severity issues will be handled privately through GitHub's security advisory feature, in collaboration with the reporter.

There is no fixed period of time by which a confirmed security issue will be resolved, as this is dependent on the issue; however, it will be a priority of the Wagtail team to issue a security release as soon as possible.

Where a security release contains one or more HIGH severity fixes, we will publish an announcement to the [Security Announcements](https://github.com/wagtail/wagtail/discussions/categories/security-announcements) channel and [Wagtail Slack](https://wagtail.org/slack/) approximately 1 week before the release, to allow site administrators to plan to upgrade promptly. If a reported issue is believed to be particularly time-sensitive – due to a known exploit in the wild, for example – the time between advance notification and public disclosure may be shortened considerably. No advance notice period will be given for security releases consisting of only MEDIUM and/or LOW severity fixes.

Security releases will be announced on the [Security Announcements](https://github.com/wagtail/wagtail/discussions/categories/security-announcements) channel and [Wagtail Slack](https://wagtail.org/slack/). You can subscribe to the Security Announcements using its [RSS Feed](https://github.com/wagtail/wagtail/discussions/categories/security-announcements.atom). At the time of the release, details of the vulnerabilities will be published as [security advisories](https://github.com/wagtail/wagtail/security/advisories?state=published) on GitHub. This describes the issue and its resolution in detail, pointing to the relevant patches and new releases, and crediting the reporter of the issue (if the reporter wishes to be publicly identified).

If you believe you or your organisation should receive full details of vulnerabilities early, please contact the Security Team using the contact channels above. We follow [Django's policy](inv:django#security-notifications) for who should receive these notifications.

## security.txt

This policy is also linked from our [security.txt](https://wagtail.org/.well-known/security.txt).

## Supported versions

At any given time, the Wagtail team provides official security support for several versions of Wagtail:

- The `main` development branch, hosted on GitHub, which will become the next release of Wagtail, receives security support. Security issues that only affect the `main` development branch and not any stable released versions are fixed in public without going through the [disclosure process](#how-security-reports-are-handled).
- The two most recent Wagtail release series receive security support.
  For example, during the development cycle leading to the release of
  Wagtail 2.6, support will be provided for Wagtail 2.5 and Wagtail 2.4. Upon the release of Wagtail 2.6, Wagtail 2.4's security support will end.
- The latest long-term support release will receive security updates.

When new releases are issued for security reasons, the accompanying notice will include a list of affected versions.
This list is comprised solely of supported versions of Wagtail: older versions may also be affected, but we do not investigate to determine that, and will not issue patches or new releases for those versions.

## Bug Bounties

Wagtail does not have a "Bug Bounty" program. Whilst we appreciate and accept reports from anyone, and will gladly give credit to you and/or your organisation, we aren't able to "reward" you for reporting the vulnerability.

["Beg Bounties"](https://www.troyhunt.com/beg-bounties/) are ever increasing among security researchers, and it's not something we condone or support.

## CVE IDs

When published, vulnerabilities in Wagtail are given a CVE (Common Vulnerability and Exposures) ID (eg `CVE-2020-15118`). The Wagtail project uses GitHub's [Security Advisories](https://github.com/wagtail/wagtail/security/advisories) to record vulnerabilities, request CVE IDs and track both upcoming and historical vulnerabilities. GitHub therefore acts as Wagtail's CNA (CVE Numbering Authority).

If you have found a vulnerability in Wagtail, please report it using the information above - **do not** request a CVE ID. CVEs will be requested by the security team as part of the resolution process and correctly populated with details and credit where necessary, and **must not** be requested otherwise.

Any CVEs issued for vulnerabilities not discussed with the Wagtail security team, or otherwise issued or requested erroneously will be disputed and may be later rejected.

## Frequently-reported issues

The following areas of concern have previously been raised by multiple researchers, but on full investigation the Wagtail security team has determined that these do not present a security issue in Wagtail. We ask researchers not to submit direct duplicates of these reports, but welcome further feedback on aspects which may have been overlooked.

### Formula / macro injection within CSV exports

In various places Wagtail provides the option to export data in CSV format, and several reporters have raised the possibility of a malicious user inserting data that will be interpreted as a formula when loaded into a spreadsheet package such as Microsoft Excel. We do not consider this to be a security vulnerability in Wagtail. CSV as defined by [RFC 4180](https://datatracker.ietf.org/doc/html/rfc4180) is purely a data format, and makes no assertions about how that data is to be interpreted; the decision made by certain software to treat some strings as executable code has no basis in the specification. As such, Wagtail cannot be responsible for the data it generates being loaded into a software package that interprets it insecurely, any more than it would be responsible for its data being loaded into a missile control system. This is consistent with [the Google security team's position](https://sites.google.com/site/bughunteruniversity/nonvuln/csv-excel-formula-injection).

Since the CSV format has no concept of formulae or macros, there is also no agreed-upon convention for escaping data to prevent it from being interpreted in that way; commonly-suggested approaches such as prefixing the field with a quote character would corrupt legitimate data (such as phone numbers beginning with '+') when interpreted by software correctly following the CSV specification.

Wagtail's data exports default to XLSX, which can be loaded into spreadsheet software without any such issues. This minimizes the risk of a user handling CSV files insecurely, as they would have to explicitly choose CSV over the more familiar XLSX format.

### Cross-site scripting through uploads

Any system that allows user-uploaded files is a potential security risk. Several historical reports have raised the issue that if image or document uploads aren't properly secured, they can potentially lead to arbitrary code execution (via [Cross-Site Scripting (XSS)](https://owasp.org/www-community/attacks/xss/)).

When Wagtail serves these files itself (ie the content is returned in the response directly), the required protections are already in place. This can be done using the [dynamic image serve](using_images_outside_wagtail) view for images and by setting [](wagtaildocs_serve_method) to `serve_view`. However, when files are served from where they're being stored directly (such as directly from the AWS S3 bucket), Wagtail has little to no control over how the files are served. Instead, developers must make sure care is taken when configuring file storage to serve files. The relevant documentation for [images](svg_security_considerations) and [documents](documents_security_considerations) should be read before serving files directly from remote storage.

Because the considerations needed for remote storage are already documented, we do not consider misconfiguration of storage, particularly when served directly from the media source, as a security vulnerability in Wagtail. This includes when using Django's built-in media serving capabilities via `MEDIA_URL`. Vulnerabilities in Wagtail's built-in serve views are still considered.

Wagtail does not sanitize JavaScript within HTML / SVG / PDF documents, though we do prevent its execution when serving files via Wagtail, using a strict [Content-Security-Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy). To the extent that browsers allow JavaScript in PDFs, they do so in a locked-down sandbox environment with no access to the origin site or the network. The ability to open an alert box from a PDF does not in itself demonstrate a viable cross-site scripting attack, and we do not consider this to be a security vulnerability. However, we would be happy to consider reports that demonstrate actual exfiltration of user data through a PDF document.

### Privilege escalation by users with user management roles

A user with "add" or "change" permission over users has the unrestricted ability to create or modify user accounts with any access level, including administrator (superuser) status, even if the user does not have those permissions themselves. This behaviour is by design, and follows logically from the permission model implemented by Wagtail and Django.

At the present time, the Wagtail team takes the position that user management permissions should only be assigned to users who are fully trusted. This is because many of the tasks that such a user would reasonably be expected to perform are ones that can inherently be exploited to gain additional access. For example, a site owner might reasonably assign "change user" permission to a member of staff in a junior support role so that they can handle password reset requests; however, the ability to reset a password is by itself sufficient to gain access to other accounts.

Securing the user management interface against all avenues for privilege escalation, while not locking down its functionality to the point of non-administrator-level users not being able to do anything meaningful, is an open design question that Wagtail does not - currently - attempt to solve. Any security reports involving a user with user management permissions performing unauthorized actions are considered out of scope.

Developers interested in revising the user management interface to accommodate untrusted users are invited to contribute to the open issue [#14100 - Prevent privilege escalation via user management features](https://github.com/wagtail/wagtail/issues/14100).

### CVEs in third-party dependencies

Many of the reports we receive originate from automated dependency scanners flagging a CVE in a library Wagtail depends on, transitively includes, or vendors. Wagtail's security policy covers vulnerabilities in our runtime / production dependencies in Python, and any third-party JavaScript libraries loaded into the Wagtail admin. We focus on scenarios where the vulnerability is reachable from a code path that is actually used in Wagtail.

Reports about development dependencies and other tooling required only to build or test Wagtail are out of scope, as none of these are shipped to Wagtail users.
