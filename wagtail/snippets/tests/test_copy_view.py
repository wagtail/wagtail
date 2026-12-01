from django.contrib.auth.models import Permission
from django.test import TestCase
from django.urls import reverse

from wagtail.test.snippets.models import StandardSnippet
from wagtail.test.testapp.models import RevisableCluster
from wagtail.test.utils import WagtailTestUtils


class TestSnippetCopyView(WagtailTestUtils, TestCase):
    def setUp(self):
        self.snippet = StandardSnippet.objects.create(text="Test snippet")
        self.url = reverse(
            StandardSnippet.snippet_viewset.get_url_name("copy"),
            args=(self.snippet.pk,),
        )
        self.user = self.login()

    def set_user_permissions(self, permission_codenames):
        self.user.is_superuser = False
        self.user.save()
        admin_permission = Permission.objects.get(
            content_type__app_label="wagtailadmin", codename="access_admin"
        )
        self.user.user_permissions.add(admin_permission)
        for codename in permission_codenames:
            permission = Permission.objects.get(
                content_type__app_label="snippetstests", codename=codename
            )
            self.user.user_permissions.add(permission)

    def test_without_permission(self):
        self.set_user_permissions([])
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 302)
        self.assertRedirects(response, reverse("wagtailadmin_home"))

    def test_with_only_add_permission(self):
        """
        A user must have add permission, and either edit or view permission on the source object,
        to access the copy view.
        """
        self.set_user_permissions(["add_standardsnippet"])
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 302)
        self.assertRedirects(response, reverse("wagtailadmin_home"))

    def test_with_add_and_change_permission(self):
        self.set_user_permissions(["add_standardsnippet", "change_standardsnippet"])

        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, "wagtailsnippets/snippets/create.html")

    def test_with_add_and_view_permission(self):
        self.set_user_permissions(["add_standardsnippet", "view_standardsnippet"])

        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, "wagtailsnippets/snippets/create.html")

    def test_without_add_permission(self):
        self.set_user_permissions(["change_standardsnippet", "view_standardsnippet"])

        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 302)
        self.assertRedirects(response, reverse("wagtailadmin_home"))

    def test_form_is_prefilled(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, "wagtailsnippets/snippets/create.html")

        # Ensure form is prefilled
        soup = self.get_soup(response.content)
        text_input = soup.select_one('input[name="text"]')
        self.assertEqual(text_input.attrs.get("value"), "Test snippet")

    def _extract_form_data(self, soup):
        form = soup.select_one("#w-editor-form")
        post_data = {}
        for el in form.select("input[name], textarea[name], select[name]"):
            name = el.get("name")
            if "__prefix__" in name or el.get("type") == "submit":
                continue
            if el.name == "textarea":
                post_data[name] = el.text.lstrip("\n")
            elif el.get("type") == "checkbox":
                if el.has_attr("checked"):
                    post_data[name] = el.get("value") or "on"
            else:
                value = el.get("value")
                post_data[name] = "" if value is None else value
        return form.get("action"), post_data

    def test_copy_with_inline_models_and_autosave(self):
        original = RevisableCluster.objects.create(text="Original")
        orig_child = original.children.create(text="Child A")
        original.save()
        copy_url = reverse(
            RevisableCluster.snippet_viewset.get_url_name("copy"),
            args=(original.pk,),
        )

        response = self.client.get(copy_url)
        self.assertEqual(response.status_code, 200)
        soup = self.get_soup(response.content)
        action_url, post_data = self._extract_form_data(soup)
        self.assertEqual(post_data["children-0-id"], str(orig_child.pk))

        # Simulate initial autosave on the copy view
        response_1 = self.client.post(
            action_url,
            post_data,
            headers={"Accept": "application/json"},
        )
        self.assertEqual(response_1.status_code, 200)
        response_1_json = response_1.json()
        self.assertTrue(response_1_json["success"])

        copied = RevisableCluster.objects.get(pk=response_1_json["pk"])
        self.assertEqual(copied.children.count(), 1)
        copy_child = copied.children.first()
        self.assertNotEqual(copy_child.pk, orig_child.pk)
        self.assertEqual(
            response_1_json["field_updates"],
            {"children-0-id": str(copy_child.pk)},
        )

        # Apply field_updates as AutosaveController does, then trigger another autosave
        post_data.update(response_1_json["field_updates"])
        edit_url = response_1_json["url"]
        response_2 = self.client.post(
            edit_url,
            post_data,
            headers={"Accept": "application/json"},
        )
        self.assertEqual(response_2.status_code, 200)
        response_2_json = response_2.json()
        self.assertTrue(response_2_json["success"])
        self.assertEqual(response_2_json["field_updates"], {})
        self.assertEqual(
            list(copied.children.values_list("pk", "text")),
            [(copy_child.pk, "Child A")],
        )

        # Final Save submission should still update the same child row
        response_3 = self.client.post(edit_url, post_data)
        self.assertEqual(response_3.status_code, 302)
        self.assertEqual(
            list(copied.children.values_list("pk", "text")),
            [(copy_child.pk, "Child A")],
        )
        self.assertEqual(
            list(original.children.values_list("pk", "text")),
            [(orig_child.pk, "Child A")],
        )

    def test_copy_with_inline_models_delete_and_add_before_autosave(self):
        original = RevisableCluster.objects.create(text="Original")
        orig_child_a = original.children.create(text="Child A")
        orig_child_b = original.children.create(text="Child B")
        original.save()
        copy_url = reverse(
            RevisableCluster.snippet_viewset.get_url_name("copy"),
            args=(original.pk,),
        )

        response = self.client.get(copy_url)
        self.assertEqual(response.status_code, 200)
        soup = self.get_soup(response.content)
        action_url, post_data = self._extract_form_data(soup)

        # Mark the first copied child for deletion and add a new child before autosaving
        post_data["children-0-DELETE"] = "on"
        post_data["children-TOTAL_FORMS"] = "3"
        post_data["children-2-id"] = ""
        post_data["children-2-text"] = "Child C"
        post_data["children-2-DELETE"] = ""

        response_1 = self.client.post(
            action_url,
            post_data,
            headers={"Accept": "application/json"},
        )
        self.assertEqual(response_1.status_code, 200)
        response_1_json = response_1.json()
        self.assertTrue(response_1_json["success"])

        copied = RevisableCluster.objects.get(pk=response_1_json["pk"])
        copy_child_b = copied.children.get(text="Child B")
        copy_child_c = copied.children.get(text="Child C")
        self.assertNotIn(copy_child_b.pk, {orig_child_a.pk, orig_child_b.pk})
        self.assertEqual(
            response_1_json["field_updates"],
            {
                "children-INITIAL_FORMS": "3",
                "children-0-id": "",
                "children-1-id": str(copy_child_b.pk),
                "children-2-id": str(copy_child_c.pk),
            },
        )

        post_data.update(response_1_json["field_updates"])
        edit_url = response_1_json["url"]
        response_2 = self.client.post(
            edit_url,
            post_data,
            headers={"Accept": "application/json"},
        )
        self.assertEqual(response_2.status_code, 200)
        response_2_json = response_2.json()
        self.assertTrue(response_2_json["success"])
        self.assertEqual(response_2_json["field_updates"], {})
        self.assertEqual(
            list(copied.children.order_by("pk").values_list("pk", "text")),
            [(copy_child_b.pk, "Child B"), (copy_child_c.pk, "Child C")],
        )
        self.assertEqual(
            list(original.children.order_by("pk").values_list("pk", "text")),
            [(orig_child_a.pk, "Child A"), (orig_child_b.pk, "Child B")],
        )
