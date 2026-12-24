from django.contrib.auth.models import AnonymousUser, Group
from django.contrib.sessions.backends.base import SessionBase
from django.test import RequestFactory, TestCase, override_settings

from wagtail.api.querysets import get_public_pages_queryset
from wagtail.models import Locale, PageViewRestriction, Site
from wagtail.test.testapp.models import EventPage, SimplePage
from wagtail.test.utils import Page, PageFixturesMixin, WagtailTestUtils


class TestGetPublicPagesQueryset(PageFixturesMixin, WagtailTestUtils, TestCase):
    fixtures = ["test.json"]

    def setUp(self):
        self.rf = RequestFactory()
        self.site = Site.objects.get(is_default_site=True)

    def _make_request(self, user=None, session=None):
        request = self.rf.get("/api/main/pages/")
        request.user = user if user is not None else AnonymousUser()
        request.session = session if session is not None else SessionBase()
        return request

    def test_multiple_leaf_and_nested_restrictions(self):
        # Add restrictions on a mix of leaf pages and nested subtrees on top of
        # the fixture restrictions.
        for url_path in [
            "/home/about-us/",
            "/home/events/businessy-events/",
            "/home/events/businessy-events/board-meetings/",
            "/home/events/saint-patrick/",
        ]:
            PageViewRestriction.objects.create(
                page=Page.objects.get(url_path=url_path),
                restriction_type=PageViewRestriction.PASSWORD,
                password="hello",
            )
        # Multiple restrictions on the same page
        PageViewRestriction.objects.create(
            page=Page.objects.get(url_path="/home/about-us/"),
            restriction_type=PageViewRestriction.LOGIN,
        )

        request = self._make_request()

        # Reference result using naive per-restriction not_descendant_of
        expected_qs = Page.objects.live().descendant_of(
            self.site.root_page, inclusive=True
        )
        for restriction in PageViewRestriction.objects.select_related("page"):
            if not restriction.accept_request(request):
                expected_qs = expected_qs.not_descendant_of(
                    restriction.page, inclusive=True
                )
        expected_ids = set(expected_qs.values_list("id", flat=True))

        # 4 queries: Site lookup, PageViewRestriction lookup, fixture GROUPS check, final Page query
        with self.assertNumQueries(4):
            actual_ids = set(
                get_public_pages_queryset(request).values_list("id", flat=True)
            )
        self.assertEqual(actual_ids, expected_ids)

        # Also works on specific page models
        expected_event_ids = set(
            EventPage.objects.filter(id__in=expected_ids).values_list("id", flat=True)
        )
        actual_event_ids = set(
            get_public_pages_queryset(request, model=EventPage).values_list(
                "id", flat=True
            )
        )
        self.assertEqual(actual_event_ids, expected_event_ids)

    def test_passed_ancestor_restriction_still_excludes_failed_descendant(self):
        PageViewRestriction.objects.all().delete()
        group_a = Group.objects.create(name="Group A")
        group_b = Group.objects.create(name="Group B")

        events_index = Page.objects.get(url_path="/home/events/")
        businessy = Page.objects.get(url_path="/home/events/businessy-events/")
        board_meetings = Page.objects.get(
            url_path="/home/events/businessy-events/board-meetings/"
        )

        # User passes ancestor restriction, fails descendant restriction
        r_ancestor = PageViewRestriction.objects.create(
            page=events_index, restriction_type=PageViewRestriction.GROUPS
        )
        r_ancestor.groups.add(group_a)
        r_descendant = PageViewRestriction.objects.create(
            page=businessy, restriction_type=PageViewRestriction.GROUPS
        )
        r_descendant.groups.add(group_b)

        user = self.create_user(username="ancestoruser", password="password")
        user.groups.add(group_a)
        request = self._make_request(user=user)

        ids = set(get_public_pages_queryset(request).values_list("id", flat=True))
        self.assertIn(events_index.id, ids)
        self.assertNotIn(businessy.id, ids)
        self.assertNotIn(board_meetings.id, ids)

    @override_settings(WAGTAIL_I18N_ENABLED=True)
    def test_i18n_multiple_locales_does_not_duplicate_restriction_clauses(self):
        PageViewRestriction.objects.all().delete()
        fr_locale = Locale.objects.create(language_code="fr")
        de_locale = Locale.objects.create(language_code="de")

        fr_home = self.site.root_page.copy_for_translation(fr_locale)
        fr_home.save_revision().publish()
        de_home = self.site.root_page.copy_for_translation(de_locale)
        de_home.save_revision().publish()

        fr_child = SimplePage(
            title="FR Child", slug="fr-child", content="bonjour", locale=fr_locale
        )
        fr_home.add_child(instance=fr_child)

        # Restrict a subtree and a leaf
        events_index = Page.objects.get(url_path="/home/events/")
        PageViewRestriction.objects.create(
            page=events_index,
            restriction_type=PageViewRestriction.PASSWORD,
            password="pw",
        )
        PageViewRestriction.objects.create(
            page=fr_child,
            restriction_type=PageViewRestriction.PASSWORD,
            password="pw",
        )

        request = self._make_request()
        qs = get_public_pages_queryset(request)
        ids = set(qs.values_list("id", flat=True))

        # Translations are included, restricted subtree & leaf are excluded
        self.assertIn(self.site.root_page_id, ids)
        self.assertIn(fr_home.id, ids)
        self.assertIn(de_home.id, ids)
        self.assertNotIn(events_index.id, ids)
        self.assertNotIn(fr_child.id, ids)

        # The restriction path must only appear once in the SQL, not once per locale
        sql = str(qs.query)
        self.assertEqual(sql.count(events_index.path), 1)

    def test_no_sites_returns_empty_queryset(self):
        Site.objects.all().delete()
        request = self._make_request()
        qs = get_public_pages_queryset(request)
        self.assertEqual(list(qs), [])
