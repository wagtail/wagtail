import swapper
from django.conf import settings
from django.db.models import Q

from wagtail.api.validators import SiteFilterValidator
from wagtail.models import PageViewRestriction

Page = swapper.load_model("wagtailcore", "Page")


def get_public_pages_queryset(request, model=Page):
    """
    Returns a queryset containing all live, public pages visible to anonymous
    API consumers, scoped to the requested site.

    Shared by the v2 pages API and the v3 public read tier.
    """
    queryset = model._default_manager.all().live()

    # Check if we have a specific site to look for
    site = SiteFilterValidator(site=request.GET.get("site"), request=request).site_obj
    if not site:
        # No sites configured
        return queryset.none()

    # Exclude pages that the user doesn't have access to.
    # Restricted pages without children are matched with a single ``id__in``;
    # only those with children need ``path__startswith``, and only when no
    # restricted ancestor already covers them.
    leaf_ids = set()
    subtree_paths = []
    for restriction in PageViewRestriction.objects.select_related("page").order_by(
        "page__path"
    ):
        if not restriction.accept_request(request):
            page = restriction.page
            if page.numchild:
                subtree_paths.append(page.path)
            else:
                leaf_ids.add(page.id)

    top_paths = []
    for path in subtree_paths:
        if not top_paths or not path.startswith(top_paths[-1]):
            top_paths.append(path)

    exclude_q = Q()
    if leaf_ids:
        exclude_q |= Q(id__in=sorted(leaf_ids))
    for path in top_paths:
        exclude_q |= Q(path__startswith=path)
    if exclude_q:
        queryset = queryset.exclude(exclude_q)

    # Scope to the requested site and (if i18n is enabled) its root translations
    root_q = queryset.descendant_of_q(site.root_page, inclusive=True)
    if getattr(settings, "WAGTAIL_I18N_ENABLED", False):
        for translation in site.root_page.get_translations():
            root_q |= queryset.descendant_of_q(translation, inclusive=True)
    queryset = queryset.filter(root_q)

    return queryset
