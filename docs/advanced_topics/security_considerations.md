(security_considerations)=

# Security considerations

[Django's security guidance](inv:django#topics/security) applies to Wagtail sites. When planning how to secure your site, also consider who can upload files, where you serve those files from, and which external services editors can use to embed content.

If you think you've found a vulnerability in Wagtail, see [](security_reporting).

```{contents}
---
local:
depth: 2
---
```

## Deployment

Review how your web server or storage provider [serves user uploads](user_uploaded_files). A file opened directly in the browser has its own response headers. The security policy on a page that links to the file doesn't apply to that response.

(content_security_policy)=

## Content Security Policy (CSP)

A [Content Security Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP) tells browsers which scripts, styles, images, and other resources a page can load. Restricting these sources helps protect against cross-site scripting (XSS).

### Setting up CSP in Django

On Django 6.0 and later, add `"django.middleware.csp.ContentSecurityPolicyMiddleware"` to your `MIDDLEWARE` setting. If you're using Django 5.2, see [django-csp](https://django-csp.readthedocs.io/en/latest/installation.html) for alternative middleware and settings.

Start with a report-only policy so you can identify violations without blocking resources. The following example for Django 6.0 and later tests a policy that restricts resources to the same origin. Add it to `settings.py`, replacing `/csp-reports/` with your [reporting endpoint](inv:django#csp-reports). Django doesn't provide this endpoint.

```python
from django.utils.csp import CSP

SECURE_CSP_REPORT_ONLY = {
    "default-src": [CSP.SELF],
    "report-uri": "/csp-reports/",
}
```

Check the browser console for violations on both the public site and the Wagtail admin. Try editing and previewing pages. For example, enforcing the policy above would block the inline script that initializes [`InlinePanel`](inline_models), preventing editors from adding related items.

Once you've tested and adjusted the policy, use [`SECURE_CSP`](inv:django#SECURE_CSP) to enforce it. See [Django's CSP guide](inv:django#howto/csp) for more details.

### Gravatar images

By default, the Wagtail admin uses Gravatar for users who haven't uploaded a profile picture. To allow these images on an HTTPS site, add the following directive to the example policy.

```python
SECURE_CSP_REPORT_ONLY["img-src"] = [CSP.SELF, "https://www.gravatar.com"]
```

If you use a different avatar provider, allow its origin instead. To disable remote avatars, set [`WAGTAIL_GRAVATAR_PROVIDER_URL`](wagtail_gravatar_provider_url) to `None`.

### Images

If you serve images from a separate origin, include it in `img-src`.

Scripts in an SVG image can run when someone opens the file directly in a browser. Wagtail's [image serve view](using_images_outside_wagtail) sets `Content-Security-Policy: default-src 'none'` when it serves the image itself. If a web server or storage provider serves the file, see [security considerations for SVG images](svg_security_considerations).

### Documents

When [`WAGTAILDOCS_SERVE_METHOD`](wagtaildocs_serve_method) is `serve_view`, Wagtail sends `Content-Security-Policy: default-src 'none'` on document responses unless you disable [`WAGTAILDOCS_BLOCK_EMBEDDED_CONTENT`](wagtaildocs_block_embedded_content). With `direct` or `redirect`, configure the server that delivers the file to send this header. See [security considerations for documents](documents_security_considerations) for additional precautions.

(csp_inline_styles)=

### Background images and responsive embeds

The [background image example](rendition_background_position_style) and the [responsive embed template](responsive_embeds) both use inline `style` attributes. A nonce can authorize a `<style>` element, but it has no effect on a `style` attribute.

-   For background images, move the declarations into a `<style>` element in your page template and [configure a nonce](inv:django#csp-nonce-config) for `style-src`.
-   For responsive embeds, override `wagtailembeds/embed_frontend.html` to use CSS classes with aspect ratios defined in an external stylesheet. Wagtail renders this template without the request, so Django's `csp_nonce` context variable is unavailable there.

If your embed provider uses an `<iframe>`, allow the origin of the frame in `frame-src`.

### Custom code and third-party packages

Keep JavaScript and CSS in external files where possible. If you need inline scripts or styles, use [nonces](inv:django#csp-nonce) on trusted `<script>` or `<style>` elements. Each response needs a fresh nonce, so avoid caching HTML that contains one.

Test any custom admin features and third-party packages with your policy before deploying them.
