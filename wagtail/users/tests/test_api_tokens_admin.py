import json
import re
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase
from django.urls import reverse
from django.utils import timezone
from freezegun import freeze_time

from wagtail.admin.utils import get_user_display_name
from wagtail.log_actions import registry as log_registry
from wagtail.models import APIToken
from wagtail.test.utils import WagtailTestUtils
from wagtail.users.wagtail_hooks import register_viewset

User = get_user_model()

TOKEN_RE = re.compile(r"wagtail_[0-9A-Za-z]{33}")


class TestAPITokenAdmin(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.root = WagtailTestUtils.create_superuser("root")

    def get(self, url_name, params=None, **kwargs):
        url = reverse(f"wagtailusers_api_tokens:{url_name}", **kwargs)
        return self.client.get(url, params or {})

    def test_index_requires_permission(self):
        self.client.force_login(self.root)
        self.assertEqual(self.get("index").status_code, 200)

        editor = WagtailTestUtils.create_user("editor")
        self.client.force_login(editor)
        # no admin access at all: redirected to the admin login
        self.assertEqual(self.get("index").status_code, 302)

    def test_index_requires_apitoken_permission(self):
        editor = WagtailTestUtils.create_user(
            "editor", permissions=["access_admin", "access_admin"]
        )
        self.client.force_login(editor)
        response = self.get("index")
        # redirected with a permission error (Wagtail's default for users
        # with admin access but without the view permission)
        self.assertEqual(response.status_code, 302)

    def test_get_add_form(self):
        self.client.force_login(self.root)
        response = self.get("add")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'name="name"')
        self.assertContains(response, 'name="user"')

    def test_create_shows_secret_on_post_response(self):
        self.client.force_login(self.root)
        response = self.client.post(
            reverse("wagtailusers_api_tokens:add"),
            {"user": self.root.pk, "name": "deploy bot"},
        )
        token = APIToken.objects.get()
        # The token is rendered directly in the POST response (no redirect).
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, token.prefix)
        matches = TOKEN_RE.findall(response.content.decode())
        self.assertEqual(len(matches), 1)
        plaintext = matches[0]

        # The full secret is never shown anywhere else.
        self.assertNotContains(self.get("index"), plaintext)
        self.assertContains(self.get("index"), token.prefix)

    def test_create_logs_action(self):
        self.client.force_login(self.root)
        self.client.post(
            reverse("wagtailusers_api_tokens:add"),
            {"user": self.root.pk, "name": "deploy bot"},
        )
        token = APIToken.objects.get()
        actions = log_registry.get_logs_for_instance(token).values_list(
            "action", flat=True
        )
        self.assertIn("wagtail.apitoken.create", actions)

    def test_self_service_create_without_cross_user_perm(self):
        plain = WagtailTestUtils.create_user(
            "plain", permissions=["access_admin", "add_apitoken"]
        )
        self.client.force_login(plain)
        response = self.client.post(
            reverse("wagtailusers_api_tokens:add"),
            {"user": plain.pk, "name": "my token"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(APIToken.objects.get().user, plain)

    def test_create_for_other_user_requires_change_user_perm(self):
        plain = WagtailTestUtils.create_user(
            "plain", permissions=["access_admin", "add_apitoken"]
        )
        other = WagtailTestUtils.create_user("other")
        self.client.force_login(plain)
        response = self.client.post(
            reverse("wagtailusers_api_tokens:add"),
            {"user": other.pk, "name": "not allowed"},
        )
        # rejected by form validation: other users are not selectable
        self.assertEqual(response.status_code, 200)
        self.assertIn("user", response.context["form"].errors)
        self.assertFalse(APIToken.objects.exists())

    def test_manager_cannot_create_token_for_superuser(self):
        manager = WagtailTestUtils.create_user(
            "mgr",
            permissions=[
                "access_admin",
                "add_apitoken",
                f"change_{User._meta.model_name}",
            ],
        )
        self.client.force_login(manager)
        response = self.client.post(
            reverse("wagtailusers_api_tokens:add"),
            {"user": self.root.pk, "name": "escalation attempt"},
        )
        # rejected by form validation: superusers are not selectable
        self.assertEqual(response.status_code, 200)
        self.assertIn("user", response.context["form"].errors)
        self.assertFalse(APIToken.objects.exists())

    def test_index_links_to_edit_and_revoke(self):
        token, _ = APIToken.create_token(user=self.root, name="deploy bot")
        self.client.force_login(self.root)
        response = self.get("index")
        self.assertEqual(response.status_code, 200)
        self.assertContains(
            response, reverse("wagtailusers_api_tokens:edit", args=[token.pk])
        )
        self.assertContains(
            response, reverse("wagtailusers_api_tokens:delete", args=[token.pk])
        )
        self.assertContains(response, "Revoke")
        self.assertNotContains(response, ">Delete<")

    def test_revoke_confirmation_uses_revoke_labels(self):
        token, _ = APIToken.create_token(user=self.root, name="deploy bot")
        self.client.force_login(self.root)
        response = self.client.get(
            reverse("wagtailusers_api_tokens:delete", args=[token.pk])
        )
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Revoke")
        self.assertContains(response, "Are you sure you want to revoke this API token?")
        self.assertContains(response, "Yes, revoke")
        self.assertContains(response, "No, don't revoke")
        self.assertNotContains(response, "Yes, delete")
        self.assertNotContains(response, "No, don't delete")

        edit_response = self.client.get(
            reverse("wagtailusers_api_tokens:edit", args=[token.pk])
        )
        self.assertContains(edit_response, "Revoke")
        self.assertNotContains(edit_response, ">Delete<")

    def test_index_scoping(self):
        APIToken.create_token(user=self.root, name="root token")
        plain = WagtailTestUtils.create_user("plain")
        APIToken.create_token(user=plain, name="plain token")
        manager = WagtailTestUtils.create_user(
            "mgr",
            permissions=[
                "access_admin",
                "view_apitoken",
                f"change_{User._meta.model_name}",
            ],
        )
        self.client.force_login(manager)
        response = self.get("index")
        self.assertContains(response, "plain token")
        # managers may not see superusers' tokens
        self.assertNotContains(response, "root token")
        # superusers see everything
        self.client.force_login(self.root)
        response = self.get("index")
        self.assertContains(response, "root token")
        self.assertContains(response, "plain token")

    def test_index_unfiltered_self_service_scope(self):
        plain = WagtailTestUtils.create_user(
            "plain", permissions=["access_admin", "view_apitoken"]
        )
        other = WagtailTestUtils.create_user("other")
        APIToken.create_token(user=plain, name="mine")
        APIToken.create_token(user=other, name="theirs")
        self.client.force_login(plain)
        response = self.get("index")
        self.assertContains(response, "mine")
        self.assertNotContains(response, "theirs")

    def test_filter_by_user(self):
        plain = WagtailTestUtils.create_user("plain")
        other = WagtailTestUtils.create_user("other")
        APIToken.create_token(user=plain, name="plain token")
        APIToken.create_token(user=other, name="other token")
        manager = WagtailTestUtils.create_user(
            "mgr",
            permissions=[
                "access_admin",
                "view_apitoken",
                f"change_{User._meta.model_name}",
            ],
        )
        self.client.force_login(manager)
        response = self.get("index", params={"user": str(plain.pk)})
        self.assertContains(response, "plain token")
        self.assertNotContains(response, "other token")

    @freeze_time("2024-06-15 12:00:00")
    def test_filter_created_range(self):
        token, _ = APIToken.create_token(user=self.root, name="dated token")
        APIToken.objects.filter(pk=token.pk).update(
            created=timezone.now() - timezone.timedelta(days=10)
        )
        today = timezone.now().date()
        self.client.force_login(self.root)
        response = self.get(
            "index",
            params={
                "created_from": str(today - timezone.timedelta(days=30)),
                "created_to": str(today - timezone.timedelta(days=5)),
            },
        )
        self.assertContains(response, "dated token")
        response = self.get(
            "index",
            params={
                "created_from": str(today),
                "created_to": str(today),
            },
        )
        self.assertNotContains(response, "dated token")

    @freeze_time("2024-06-15 12:00:00")
    def test_filter_last_used_at_range(self):
        token, _ = APIToken.create_token(user=self.root, name="used token")
        used_at = timezone.now() - timezone.timedelta(days=3)
        APIToken.objects.filter(pk=token.pk).update(last_used_at=used_at)
        today = timezone.now().date()
        self.client.force_login(self.root)
        response = self.get(
            "index",
            params={
                "last_used_at_from": str(today - timezone.timedelta(days=7)),
                "last_used_at_to": str(today),
            },
        )
        self.assertContains(response, "used token")
        response = self.get(
            "index",
            params={
                "last_used_at_from": str(today - timezone.timedelta(days=2)),
                "last_used_at_to": str(today - timezone.timedelta(days=1)),
            },
        )
        self.assertNotContains(response, "used token")

    def test_filter_revoked(self):
        APIToken.create_token(user=self.root, name="active token")
        revoked, _ = APIToken.create_token(user=self.root, name="revoked token")
        revoked.revoke()
        self.client.force_login(self.root)
        response = self.get("index", params={"revoked": "True"})
        self.assertContains(response, "revoked token")
        self.assertNotContains(response, "active token")
        response = self.get("index", params={"revoked": "False"})
        self.assertContains(response, "active token")
        self.assertNotContains(response, "revoked token")

    def test_crafted_user_filter_cannot_bypass_scope(self):
        plain = WagtailTestUtils.create_user(
            "plain", permissions=["access_admin", "view_apitoken"]
        )
        other = WagtailTestUtils.create_user("other")
        APIToken.create_token(user=other, name="secret token")
        self.client.force_login(plain)
        response = self.get("index", params={"user": str(other.pk)})
        self.assertNotContains(response, "secret token")

    def test_edit_status_reflects_active_and_revoked(self):
        token, _ = APIToken.create_token(user=self.root, name="deploy bot")
        self.client.force_login(self.root)
        response = self.client.get(
            reverse("wagtailusers_api_tokens:edit", args=[token.pk])
        )
        self.assertContains(response, "Active")
        self.assertNotContains(response, "Status: Live")

        token.revoke()
        response = self.client.get(
            reverse("wagtailusers_api_tokens:edit", args=[token.pk])
        )
        self.assertContains(response, "Revoked")
        self.assertNotContains(response, "Active")

    def test_edit_usage_shows_last_used(self):
        token, _ = APIToken.create_token(user=self.root, name="deploy bot")
        self.client.force_login(self.root)
        response = self.client.get(
            reverse("wagtailusers_api_tokens:edit", args=[token.pk])
        )
        self.assertContains(response, "Never")
        self.assertNotContains(response, "Used 0 times")
        self.assertNotContains(
            response, reverse("wagtailusers_api_tokens:usage", args=[token.pk])
        )

        token.last_used_at = timezone.now()
        token.save(update_fields=["last_used_at"])
        response = self.client.get(
            reverse("wagtailusers_api_tokens:edit", args=[token.pk])
        )
        self.assertContains(response, "just now")
        self.assertNotContains(response, "Never")

    def test_edit_scoped_to_manageable_tokens(self):
        token, _ = APIToken.create_token(user=self.root, name="root token")
        manager = WagtailTestUtils.create_user(
            "mgr",
            permissions=[
                "access_admin",
                "change_apitoken",
                f"change_{User._meta.model_name}",
            ],
        )
        self.client.force_login(manager)
        # managers may not open the rename view for a superuser's token
        response = self.client.get(
            reverse("wagtailusers_api_tokens:edit", args=[token.pk])
        )
        self.assertEqual(response.status_code, 404)
        # but can rename their own
        own, _ = APIToken.create_token(user=manager, name="mgr token")
        response = self.client.post(
            reverse("wagtailusers_api_tokens:edit", args=[own.pk]),
            {"name": "renamed"},
        )
        self.assertEqual(response.status_code, 302)
        own.refresh_from_db()
        self.assertEqual(own.name, "renamed")

    def test_revoke_confirmation_scoped_to_manageable_tokens(self):
        token, _ = APIToken.create_token(user=self.root, name="root token")
        manager = WagtailTestUtils.create_user(
            "mgr",
            permissions=[
                "access_admin",
                "delete_apitoken",
                f"change_{User._meta.model_name}",
            ],
        )
        self.client.force_login(manager)
        response = self.client.get(
            reverse("wagtailusers_api_tokens:delete", args=[token.pk])
        )
        self.assertEqual(response.status_code, 404)

    def test_history_and_usage_scoped_to_manageable_tokens(self):
        root_token, _ = APIToken.create_token(user=self.root, name="root token")
        manager = WagtailTestUtils.create_user(
            "mgr",
            permissions=[
                "access_admin",
                "change_apitoken",
                f"change_{User._meta.model_name}",
            ],
        )
        editor = WagtailTestUtils.create_user(
            "editor",
            permissions=["access_admin", "change_apitoken"],
        )
        manager_token, _ = APIToken.create_token(user=manager, name="mgr token")
        editor_token, _ = APIToken.create_token(user=editor, name="editor token")
        cases = [
            (manager, root_token, 404),
            (manager, manager_token, 200),
            (manager, editor_token, 200),
            (editor, manager_token, 404),
            (editor, editor_token, 200),
        ]
        for url_name in ("history", "history_results", "usage"):
            for user, token, status_code in cases:
                with self.subTest(
                    url_name=url_name, user=user.get_username(), token=token.name
                ):
                    self.client.force_login(user)
                    response = self.get(url_name, args=[token.pk])
                    self.assertEqual(response.status_code, status_code)

    def test_revoke_soft_deletes_and_logs(self):
        token, _ = APIToken.create_token(user=self.root, name="deploy bot")
        self.client.force_login(self.root)
        response = self.client.post(
            reverse("wagtailusers_api_tokens:delete", args=[token.pk])
        )
        self.assertEqual(response.status_code, 302)
        token.refresh_from_db()
        self.assertIsNotNone(token.revoked_at)
        # the row is kept for the audit trail
        self.assertTrue(APIToken.objects.filter(pk=token.pk).exists())
        actions = log_registry.get_logs_for_instance(token).values_list(
            "action", flat=True
        )
        self.assertIn("wagtail.apitoken.revoke", actions)


class TestAPITokenUserChooser(WagtailTestUtils, TestCase):
    """
    The "user" field of the create form is a searchable, paginated chooser
    instead of a <select> listing every manageable user, which does not scale
    to large user tables. The chooser must apply the same scoping as
    get_manageable_token_owners() at every entry point.
    """

    @classmethod
    def setUpTestData(cls):
        cls.root = WagtailTestUtils.create_superuser("root")
        cls.manager = WagtailTestUtils.create_user(
            "mgr",
            permissions=[
                "access_admin",
                "add_apitoken",
                f"change_{User._meta.model_name}",
            ],
        )
        cls.plain = WagtailTestUtils.create_user(
            "plain", permissions=["access_admin", "add_apitoken"]
        )
        cls.others = [
            WagtailTestUtils.create_user(f"bulkuser{i:02d}") for i in range(25)
        ]

    def chooser_url(self, url_name, **kwargs):
        return reverse(f"wagtailusers_api_token_user_chooser:{url_name}", **kwargs)

    def get_html(self, url_name, params=None):
        response = self.client.get(self.chooser_url(url_name), params or {})
        self.assertEqual(response.status_code, 200)
        if response["Content-Type"].startswith("application/json"):
            return json.loads(response.content)["html"]
        return response.content.decode()

    def test_add_form_does_not_render_every_user(self):
        self.client.force_login(self.root)
        response = self.client.get(reverse("wagtailusers_api_tokens:add"))
        self.assertEqual(response.status_code, 200)
        self.assertNotContains(response, "<select")
        self.assertNotContains(response, "bulkuser00@example.com")
        self.assertNotContains(response, "bulkuser24@example.com")
        # the chooser widget is wired up to the token-specific chooser
        self.assertContains(response, self.chooser_url("choose"))

    def test_add_form_loads_chooser_widget_js(self):
        self.client.force_login(self.root)
        response = self.client.get(reverse("wagtailusers_api_tokens:add"))
        self.assertContains(response, "wagtailadmin/js/chooser-widget.js")

    def test_add_form_with_valid_submission_still_works(self):
        self.client.force_login(self.manager)
        response = self.client.post(
            reverse("wagtailusers_api_tokens:add"),
            {"user": self.others[3].pk, "name": "chosen via chooser"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(APIToken.objects.get().user, self.others[3])

    def test_rerendered_form_shows_chosen_user(self):
        self.client.force_login(self.manager)
        response = self.client.post(
            reverse("wagtailusers_api_tokens:add"),
            {"user": self.others[3].pk, "name": ""},
        )
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, get_user_display_name(self.others[3]))

    def test_rerendered_form_does_not_disclose_out_of_scope_user(self):
        # a plain user can only choose themselves; submitting someone else's
        # pk must not leak that user's display name when the form re-renders
        victim = WagtailTestUtils.create_user(
            "victim", first_name="Hidden", last_name="Person"
        )
        self.client.force_login(self.plain)
        response = self.client.post(
            reverse("wagtailusers_api_tokens:add"),
            {"user": victim.pk, "name": "sneaky"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("user", response.context["form"].errors)
        self.assertNotContains(response, get_user_display_name(victim))
        self.assertNotContains(response, victim.email)

    def test_choose_lists_manageable_users_for_superuser(self):
        self.client.force_login(self.root)
        html = self.get_html("choose_results", {"q": "mgr"})
        self.assertIn(get_user_display_name(self.manager), html)
        html = self.get_html("choose_results", {"q": "root"})
        self.assertIn(get_user_display_name(self.root), html)

    def test_choose_excludes_superusers_for_manager(self):
        self.client.force_login(self.manager)
        html = self.get_html("choose_results", {"q": "root"})
        self.assertIn("there are no matches", html)
        self.assertNotIn("data-chooser-modal-choice", html)
        html = self.get_html("choose_results", {"q": "plain"})
        self.assertIn(get_user_display_name(self.plain), html)

    def test_choose_only_lists_self_without_change_user_perm(self):
        self.client.force_login(self.plain)
        html = self.get_html("choose")
        self.assertIn(get_user_display_name(self.plain), html)
        self.assertNotIn(get_user_display_name(self.manager), html)
        self.assertNotIn(get_user_display_name(self.others[0]), html)

    def test_choose_is_paginated(self):
        self.client.force_login(self.root)
        response = self.client.get(self.chooser_url("choose_results"))
        self.assertEqual(response.status_code, 200)
        # 25 bulk users + root + mgr + plain
        paginator = response.context["results"].paginator
        self.assertEqual(paginator.count, 28)
        self.assertEqual(len(response.context["results"]), paginator.per_page)
        self.assertLess(paginator.per_page, 28)

        response = self.client.get(self.chooser_url("choose_results"), {"p": 2})
        self.assertEqual(response.status_code, 200)

    def test_choose_search(self):
        self.client.force_login(self.root)
        target = self.others[7]
        html = self.get_html("choose_results", {"q": target.email})
        self.assertIn(get_user_display_name(target), html)
        self.assertNotIn(get_user_display_name(self.others[8]), html)

    def test_choose_search_is_case_insensitive(self):
        self.client.force_login(self.root)
        target = self.others[7]
        html = self.get_html("choose_results", {"q": target.email.upper()})
        self.assertIn(get_user_display_name(target), html)

    def test_choose_modal_has_search_box(self):
        self.client.force_login(self.root)
        self.assertIn('name="q"', self.get_html("choose"))

    def test_chosen_returns_manageable_user(self):
        self.client.force_login(self.manager)
        response = self.client.get(self.chooser_url("chosen", args=[self.plain.pk]))
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        self.assertEqual(data["step"], "chosen")
        self.assertEqual(data["result"]["id"], str(self.plain.pk))
        self.assertEqual(data["result"]["title"], get_user_display_name(self.plain))

    def test_chosen_404s_for_out_of_scope_user(self):
        self.client.force_login(self.manager)
        # superusers are out of scope for a manager
        response = self.client.get(self.chooser_url("chosen", args=[self.root.pk]))
        self.assertEqual(response.status_code, 404)

        self.client.force_login(self.plain)
        response = self.client.get(self.chooser_url("chosen", args=[self.manager.pk]))
        self.assertEqual(response.status_code, 404)

    def test_chosen_response_is_identical_for_missing_and_out_of_scope_users(self):
        self.client.force_login(self.plain)
        missing_pk = "does-not-exist-99999"
        out_of_scope = self.client.get(
            self.chooser_url("chosen", args=[self.manager.pk])
        )
        missing = self.client.get(self.chooser_url("chosen", args=[missing_pk]))
        self.assertEqual(out_of_scope.status_code, missing.status_code)

    def test_chosen_multiple_ignores_malformed_ids(self):
        self.client.force_login(self.manager)
        response = self.client.get(
            self.chooser_url("chosen_multiple"),
            {"id": [self.plain.pk, "not-a-valid-pk-!"]},
        )
        self.assertEqual(response.status_code, 200)

    def test_rerendered_form_tolerates_malformed_user_value(self):
        self.client.force_login(self.manager)
        response = self.client.post(
            reverse("wagtailusers_api_tokens:add"),
            {"user": "not-a-valid-pk-!", "name": "bad"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("user", response.context["form"].errors)

    def test_chosen_multiple_drops_out_of_scope_users(self):
        self.client.force_login(self.manager)
        response = self.client.get(
            self.chooser_url("chosen_multiple"),
            {"id": [self.plain.pk, self.root.pk]},
        )
        self.assertEqual(response.status_code, 200)
        result = json.loads(response.content)["result"]
        self.assertEqual([item["id"] for item in result], [str(self.plain.pk)])

    def test_chooser_cannot_be_used_to_create_users(self):
        creator = WagtailTestUtils.create_user(
            "creator",
            permissions=[
                "access_admin",
                "add_apitoken",
                f"add_{User._meta.model_name}",
                f"change_{User._meta.model_name}",
            ],
        )
        self.client.force_login(creator)
        user_count = User.objects.count()
        # no 'create' tab is offered...
        self.assertNotIn('id="tab-create"', self.get_html("choose"))
        # ...and the endpoint itself refuses to create anything
        self.client.post(
            self.chooser_url("create"),
            {"username": "sneaky", "email": "sneaky@example.com"},
        )
        self.assertEqual(User.objects.count(), user_count)

    def test_chooser_requires_add_apitoken_permission(self):
        viewer = WagtailTestUtils.create_user(
            "viewer",
            permissions=["access_admin", f"change_{User._meta.model_name}"],
        )
        self.client.force_login(viewer)
        for url_name, kwargs in [
            ("choose", {}),
            ("choose_results", {}),
            ("chosen", {"args": [self.plain.pk]}),
            ("chosen_multiple", {}),
        ]:
            with self.subTest(url_name=url_name):
                response = self.client.get(self.chooser_url(url_name, **kwargs))
                self.assertNotEqual(response.status_code, 200)

    def test_chooser_requires_login(self):
        response = self.client.get(self.chooser_url("choose"))
        self.assertEqual(response.status_code, 302)

    def test_widget_is_not_registered_for_all_user_foreign_keys(self):
        # The chooser is only meant for the API token form; it must not
        # replace the default widget for every ForeignKey to the user model.
        from wagtail.admin.forms.models import formfield_for_dbfield

        field = APIToken._meta.get_field("user")
        form_field = formfield_for_dbfield(field)
        self.assertNotIn("chooser", type(form_field.widget).__name__.lower())


class TestAPITokenViewSetRegistration(SimpleTestCase):
    def test_registered_when_v3_installed(self):
        with patch("wagtail.users.wagtail_hooks.apps.is_installed", return_value=True):
            names = [vs.name for vs in register_viewset()]
        self.assertIn("wagtailusers_api_tokens", names)

    def test_omitted_when_v3_not_installed(self):
        with patch("wagtail.users.wagtail_hooks.apps.is_installed", return_value=False):
            names = [vs.name for vs in register_viewset()]
        self.assertNotIn("wagtailusers_api_tokens", names)

    def test_user_chooser_registered_with_tokens_when_v3_installed(self):
        with patch("wagtail.users.wagtail_hooks.apps.is_installed", return_value=True):
            names = [vs.name for vs in register_viewset()]
        self.assertIn("wagtailusers_api_token_user_chooser", names)

    def test_user_chooser_omitted_when_v3_not_installed(self):
        with patch("wagtail.users.wagtail_hooks.apps.is_installed", return_value=False):
            names = [vs.name for vs in register_viewset()]
        self.assertNotIn("wagtailusers_api_token_user_chooser", names)
