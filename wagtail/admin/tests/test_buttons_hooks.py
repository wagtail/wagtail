from django.contrib.auth.models import AbstractBaseUser, Group
from django.test import SimpleTestCase, TestCase
from django.urls import reverse
from django.utils.http import urlencode

from wagtail import hooks
from wagtail.admin import widgets as wagtailadmin_widgets
from wagtail.admin.wagtail_hooks import page_header_buttons, page_listing_more_buttons
from wagtail.admin.widgets.button import Button
from wagtail.test.testapp.models import SimpleChildPage, SimplePage, SimpleParentPage
from wagtail.test.utils import Page, WagtailTestUtils


class TestButtonsHooks(WagtailTestUtils, TestCase):
    def setUp(self):
        self.user = self.login()

        self.root_page = Page.objects.get(id=2)
        self.child_page = self.root_page.add_child(
            instance=SimplePage(
                title="Public page",
                content="hello",
                live=True,
            )
        )


class TestPageListingButtonsHooks(TestButtonsHooks):
    def test_register_page_listing_buttons_new_signature(self):
        def page_listing_buttons_new_signature(page, user, next_url=None):
            if not isinstance(user, AbstractBaseUser):
                raise TypeError("expected a user instance")

            yield wagtailadmin_widgets.ListingButton(
                "Another useless page listing button", "/custom-url", priority=10
            )

        with hooks.register_temporarily(
            "register_page_listing_buttons", page_listing_buttons_new_signature
        ):
            response = self.client.get(
                reverse("wagtailadmin_explore", args=(self.root_page.id,))
            )

        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(
            response, "wagtailadmin/shared/button_with_dropdown.html"
        )
        self.assertTemplateUsed(
            response, "wagtailadmin/pages/listing/_button_with_dropdown.html"
        )
        self.assertTemplateUsed(response, "wagtailadmin/shared/buttons.html")

        self.assertContains(response, "Another useless page listing button")


class TestPageListingMoreButtonsHooks(TestButtonsHooks):
    def test_register_page_listing_more_buttons_with_new_signature(self):
        def page_listing_more_buttons(page, user, next_url=None):
            if not isinstance(user, AbstractBaseUser):
                raise TypeError("expected a user instance")

            yield wagtailadmin_widgets.Button(
                'Another useless button in default "More" dropdown',
                "/custom-url",
                priority=10,
            )

        with hooks.register_temporarily(
            "register_page_listing_more_buttons", page_listing_more_buttons
        ):
            response = self.client.get(
                reverse("wagtailadmin_explore", args=(self.root_page.id,))
            )

        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(
            response, "wagtailadmin/shared/button_with_dropdown.html"
        )
        self.assertTemplateUsed(
            response, "wagtailadmin/pages/listing/_button_with_dropdown.html"
        )
        self.assertTemplateUsed(response, "wagtailadmin/shared/buttons.html")

        self.assertContains(
            response, "Another useless button in default &quot;More&quot; dropdown"
        )

    def test_custom_button_with_dropdown_with_new_signature(self):
        def page_custom_listing_buttons(page, user, next_url=None):
            yield wagtailadmin_widgets.ButtonWithDropdownFromHook(
                "One more more button",
                hook_name="register_page_listing_one_more_more_buttons",
                page=page,
                user=user,
                next_url=next_url,
                attrs={"target": "_blank", "rel": "noreferrer"},
                priority=50,
            )

        def page_custom_listing_more_buttons(page, user, next_url=None):
            if not isinstance(user, AbstractBaseUser):
                raise TypeError("expected a user instance")

            yield wagtailadmin_widgets.Button(
                'Another useless dropdown button in "One more more button" dropdown',
                "/custom-url",
                priority=10,
            )

        with (
            hooks.register_temporarily(
                "register_page_listing_buttons",
                page_custom_listing_buttons,
            ),
            hooks.register_temporarily(
                "register_page_listing_one_more_more_buttons",
                page_custom_listing_more_buttons,
            ),
        ):
            response = self.client.get(
                reverse("wagtailadmin_explore", args=(self.root_page.id,))
            )

        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(
            response, "wagtailadmin/shared/button_with_dropdown.html"
        )
        self.assertTemplateUsed(
            response, "wagtailadmin/pages/listing/_button_with_dropdown.html"
        )
        self.assertTemplateUsed(response, "wagtailadmin/shared/buttons.html")

        self.assertContains(response, "One more more button")
        self.assertContains(
            response,
            "Another useless dropdown button in &quot;One more more button&quot; dropdown",
        )

    def test_delete_button_with_next_url(self):
        """
        Ensure that the built in delete button supports a next_url provided.
        """

        # page_listing_more_button generator yields only `Delete button` with this permission set
        page = self.root_page
        base_url = reverse("wagtailadmin_pages:delete", args=[page.id])

        next_url = "a/random/url/"
        full_url = base_url + "?" + urlencode({"next": next_url})

        buttons = page_listing_more_buttons(page, user=self.user, next_url=next_url)
        delete_button = next(button for button in buttons if button.label == "Delete")

        self.assertEqual(delete_button.url, full_url)

    def test_buttons_with_rel_attribute(self):
        """
        Ensure that PageMenuItem can specify a rel attribute for the link.
        """
        self.child_page.save_revision()
        response = self.client.get(
            reverse("wagtailadmin_explore", args=(self.root_page.id,))
        )
        self.assertEqual(response.status_code, 200)
        soup = self.get_soup(response.content)
        buttons = soup.select("td li [data-controller='w-dropdown'] a[rel]")
        self.assertEqual(len(buttons), 2)
        self.assertEqual(
            {button.text.strip() for button in buttons},
            {"View live", "View draft"},
        )
        self.assertEqual(
            [button.get("rel") for button in buttons],
            [["noreferrer"], ["noreferrer"]],
        )

    def test_delete_button_with_invalid_next_url(self):
        """
        Ensure that the built in delete button on page listing will not use
        the next_url provided if that URL is directing the user to edit the page.
        As the page is now deleted and cannot be edited.
        """

        page = self.root_page

        base_url = reverse("wagtailadmin_pages:delete", args=[page.id])
        next_url = reverse("wagtailadmin_explore", args=[page.id])

        buttons = page_listing_more_buttons(page, user=self.user, next_url=next_url)

        delete_button = next(button for button in buttons if button.label == "Delete")

        # check that the next_url is NOT included as it will not be available after deletion
        self.assertEqual(delete_button.url, base_url)

        # check that the unpublish button does correctly still include the next_url
        unpublish_base_url = reverse("wagtailadmin_pages:unpublish", args=[page.id])
        unpublish_button = next(
            button for button in buttons if button.label == "Unpublish"
        )
        full_url = unpublish_base_url + "?" + urlencode({"next": next_url})
        self.assertEqual(unpublish_button.url, full_url)

    def test_reorder_button_visibility(self):
        page = self.root_page

        # Test with a user with no publish permission (and thus no ability to reorder)
        editor = self.create_user(username="editor", password="password")
        editor.groups.add(Group.objects.get(name="Editors"))

        # no button returned
        buttons = [
            button
            for button in page_listing_more_buttons(page, user=editor)
            if button.is_shown(user=editor)
        ]
        self.assertEqual(
            len([button for button in buttons if button.label == "Sort menu order"]), 0
        )

        # Test with a user with publish permission
        publisher = self.create_user(username="publisher", password="password")
        publisher.groups.add(Group.objects.get(name="Moderators"))

        # page_listing_more_button generator yields `Sort menu order button`
        buttons = [
            button
            for button in page_listing_more_buttons(page, user=publisher)
            if button.is_shown(user=publisher)
        ]
        reorder_button = next(
            button for button in buttons if button.label == "Sort menu order"
        )

        self.assertEqual(reorder_button.url, "/admin/pages/%d/?ordering=ord" % page.id)


class TestPageHeaderButtonsHooks(TestButtonsHooks):
    def test_register_page_header_buttons_new_signature(self):
        def custom_page_header_buttons(page, user, view_name, next_url=None):
            if not isinstance(user, AbstractBaseUser):
                raise TypeError("expected a user instance")

            if view_name != "edit":
                raise ValueError("expected view_name to be 'edit'")

            yield wagtailadmin_widgets.Button(
                "Another useless header button", "/custom-url", priority=10
            )

        with hooks.register_temporarily(
            "register_page_header_buttons", custom_page_header_buttons
        ):
            response = self.client.get(
                reverse("wagtailadmin_pages:edit", args=(self.root_page.id,))
            )

        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, "wagtailadmin/shared/headers/_actions.html")
        self.assertTemplateUsed(
            response, "wagtailadmin/shared/button_with_dropdown.html"
        )

        self.assertContains(response, "Another useless header button")

    def test_construct_page_header_buttons(self):
        calls = []

        def remove_delete_button(buttons, page, user, view_name, next_url=None):
            calls.append(
                {
                    "labels": [button.label for button in buttons],
                    "page": page,
                    "user": user,
                    "view_name": view_name,
                    "next_url": next_url,
                }
            )
            buttons[:] = [button for button in buttons if button.label != "Delete"]

        edit_url = reverse("wagtailadmin_pages:edit", args=(self.child_page.id,))
        delete_url = reverse("wagtailadmin_pages:delete", args=(self.child_page.id,))

        # Without the hook, the delete button is in the header dropdown
        response = self.client.get(edit_url)
        soup = self.get_soup(response.content)
        dropdown = soup.select_one(".w-slim-header .w-dropdown")
        self.assertIsNotNone(dropdown.select_one(f'a[href^="{delete_url}"]'))

        with hooks.register_temporarily(
            "construct_page_header_buttons", remove_delete_button
        ):
            response = self.client.get(edit_url)

        self.assertEqual(response.status_code, 200)
        soup = self.get_soup(response.content)
        dropdown = soup.select_one(".w-slim-header .w-dropdown")
        self.assertIsNone(dropdown.select_one(f'a[href^="{delete_url}"]'))
        # Other buttons are left in place
        self.assertIsNotNone(
            dropdown.select_one(
                f'a[href^="{reverse("wagtailadmin_pages:copy", args=(self.child_page.id,))}"]'
            )
        )

        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0]["page"].id, self.child_page.id)
        self.assertEqual(calls[0]["user"], self.user)
        self.assertEqual(calls[0]["view_name"], "edit")
        self.assertEqual(calls[0]["next_url"], edit_url)
        # The hook receives the buttons in the order they are displayed
        self.assertIn("Delete", calls[0]["labels"])
        self.assertLess(
            calls[0]["labels"].index("Move"), calls[0]["labels"].index("Delete")
        )

    def test_construct_page_header_buttons_on_index_view(self):
        def modify_buttons(buttons, page, user, view_name, next_url=None):
            if view_name != "index":
                raise ValueError("expected view_name to be 'index'")
            for button in buttons:
                if button.label == "Delete":
                    button.label = "Bin this page"

        with hooks.register_temporarily(
            "construct_page_header_buttons", modify_buttons
        ):
            response = self.client.get(
                reverse("wagtailadmin_explore", args=(self.child_page.id,))
            )

        self.assertEqual(response.status_code, 200)
        soup = self.get_soup(response.content)
        delete_url = reverse("wagtailadmin_pages:delete", args=(self.child_page.id,))
        delete_button = soup.select_one(
            f'.w-slim-header .w-dropdown a[href^="{delete_url}"]'
        )
        self.assertIsNotNone(delete_button)
        self.assertEqual(delete_button.get_text(strip=True), "Bin this page")

    def test_hide_dropdown_on_breadcrumbs_open_and_close(self):
        response = self.client.get(
            reverse("wagtailadmin_pages:edit", args=(self.root_page.id,))
        )

        self.assertEqual(response.status_code, 200)
        soup = self.get_soup(response.content)
        dropdown = soup.select_one(".w-slim-header .w-dropdown")
        self.assertIsNotNone(dropdown)
        self.assertLessEqual(
            {
                "w-breadcrumbs:opened@document->w-dropdown#hide",
                "w-breadcrumbs:closed@document->w-dropdown#hide",
            },
            set(dropdown.get("data-action").split()),
        )

    def test_delete_button_with_next_url(self):
        """
        Ensure that the built in delete button supports a next_url provided.
        """

        page = self.root_page
        base_url = reverse("wagtailadmin_pages:delete", args=[page.id])

        next_url = "a/random/url/"
        full_url = base_url + "?" + urlencode({"next": next_url})

        buttons = page_header_buttons(
            page, self.user, view_name="index", next_url=next_url
        )
        delete_button = next(button for button in buttons if button.label == "Delete")

        self.assertEqual(delete_button.url, full_url)

    def test_delete_button_with_invalid_next_url(self):
        """
        Ensure that the built in delete button on page edit/home (header button) will not use
        the next_url provided if that URL is directing the user to edit the page.
        As the page is now deleted and cannot be edited.
        """

        page = self.root_page

        base_url = reverse("wagtailadmin_pages:delete", args=[page.id])
        next_url = reverse("wagtailadmin_explore", args=[page.id])

        buttons = page_header_buttons(
            page, self.user, view_name="index", next_url=next_url
        )

        delete_button = next(button for button in buttons if button.label == "Delete")

        # check that the next_url is NOT included as it will not be available after deletion (page listing)
        self.assertEqual(delete_button.url, base_url)

        base_url = reverse("wagtailadmin_pages:delete", args=[page.id])
        next_url = reverse("wagtailadmin_pages:edit", args=[page.id])

        buttons = page_header_buttons(
            page, self.user, view_name="index", next_url=next_url
        )

        delete_button = next(button for button in buttons if button.label == "Delete")

        # check that the next_url is NOT included as it will not be available after deletion (edit page)
        self.assertEqual(delete_button.url, base_url)

        # check that any buttons after do correctly still include the next_url
        unpublish_base_url = reverse("wagtailadmin_pages:unpublish", args=[page.id])
        unpublish_button = next(
            button for button in buttons if button.label == "Unpublish"
        )
        full_url = unpublish_base_url + "?" + urlencode({"next": next_url})
        self.assertEqual(unpublish_button.url, full_url)

    def test_add_child_not_shown_when_no_subpage_type_available_to_create(self):
        simple_parent_page = SimpleParentPage(
            title="Simple parent",
            slug="simple-parent",
        )
        self.root_page.add_child(instance=simple_parent_page)
        simple_child_page = SimpleChildPage(
            title="Simple child",
            slug="simple-child",
        )
        simple_parent_page.add_child(instance=simple_child_page)

        buttons = page_header_buttons(simple_parent_page, self.user, view_name="edit")
        add_subpage_button = next(
            button for button in buttons if button.label == "Add child page"
        )
        self.assertFalse(add_subpage_button.is_shown(user=self.user))


class TestButtonRendering(WagtailTestUtils, SimpleTestCase):
    @classmethod
    def setUpClass(cls):
        cls.link_button = Button(
            "Go to URL",
            "/url",
            classname="class1 class2",
            icon_name="globe",
            attrs={"data-test": "value"},
        )
        cls.action_button = Button(
            "Perform action",
            classname="class3 class4",
            icon_name="cog",
            attrs={"data-action": "perform"},
        )
        cls.submit_button = Button(
            "Submit form",
            classname="class3 class4",
            icon_name="cog",
            attrs={"type": "submit", "data-action": "perform"},
        )

    def test_link_button_renders_as_anchor_tag(self):
        html = self.link_button.render_html({})
        soup = self.get_soup(html)
        link = soup.select_one("a")
        self.assertIsNotNone(link)
        self.assertEqual(link.get("href"), "/url")
        self.assertEqual(set(link.get("class")), {"class1", "class2"})
        self.assertEqual(link.get("data-test"), "value")
        icon = link.select_one("svg use[href='#icon-globe']")
        self.assertIsNotNone(icon)

    def test_action_button_renders_as_button_tag(self):
        html = self.action_button.render_html({})
        soup = self.get_soup(html)
        button = soup.select_one("button")
        self.assertIsNotNone(button)
        self.assertEqual(button.get("type"), "button")
        self.assertEqual(set(button.get("class")), {"class3", "class4"})
        self.assertEqual(button.get("data-action"), "perform")
        icon = button.select_one("svg use[href='#icon-cog']")
        self.assertIsNotNone(icon)

    def test_button_allows_submit_type(self):
        html = self.submit_button.render_html({})
        soup = self.get_soup(html)
        button = soup.select_one("button")
        self.assertIsNotNone(button)
        self.assertEqual(button.get("type"), "submit")
        self.assertEqual(set(button.get("class")), {"class3", "class4"})
        self.assertEqual(button.get("data-action"), "perform")
        icon = button.select_one("svg use[href='#icon-cog']")
        self.assertIsNotNone(icon)


class ButtonComparisonTestCase(SimpleTestCase):
    """Tests the comparison functions."""

    def setUp(self):
        self.button1 = Button(
            "Label 1", "/url1", classname="class1 class2", priority=100
        )
        self.button2 = Button(
            "Label 2", "/url2", classname="class2 class3", priority=200
        )
        self.button3 = Button(
            "Label 1", "/url3", classname="class1 class2", priority=300
        )
        self.button4 = Button(
            "Label 1", "/url1", classname="class1 class2", priority=100
        )

    def test_eq(self):
        # Same properties, should be equal
        self.assertTrue(self.button1 == self.button4)

        # Different priority, should not be equal
        self.assertFalse(self.button1 == self.button2)

        # Different URL, should not be equal
        self.assertFalse(self.button1 == self.button3)

        # Not a Button, should not be equal
        self.assertFalse(self.button1 == "Something")

    def test_lt(self):
        # Less priority, should be True
        self.assertTrue(self.button1 < self.button2)

        # Same label, but less priority, should be True
        self.assertTrue(self.button1 < self.button3)

        # Greater priority, should be False
        self.assertFalse(self.button2 < self.button1)

        # Not a Button, should raise TypeError
        with self.assertRaises(TypeError):
            self.button1 < "Something"

    def test_le(self):
        # Less priority, should be True
        self.assertTrue(self.button1 <= self.button2)

        # Same label, but less priority, should be True
        self.assertTrue(self.button1 <= self.button3)

        # Same object, should be True
        self.assertTrue(self.button1 <= self.button1)

        # Same label and priority, should be True
        self.assertTrue(self.button1 <= self.button4)

        # Greater priority, should be False
        self.assertFalse(self.button2 <= self.button1)

        # Not a Button, should raise TypeError
        with self.assertRaises(TypeError):
            self.button1 <= "Something"

    def test_gt(self):
        # Greater priority, should be True
        self.assertTrue(self.button2 > self.button1)

        # Same label, but greater priority, should be True
        self.assertTrue(self.button3 > self.button1)

        # Less priority, should be False
        self.assertFalse(self.button1 > self.button2)

        # Not a Button, should raise TypeError
        with self.assertRaises(TypeError):
            self.button1 > "Something"

    def test_ge(self):
        # Greater priority, should be True
        self.assertTrue(self.button2 >= self.button1)

        # Same label, but greater priority, should be True
        self.assertTrue(self.button3 >= self.button1)

        # Same object, should be True
        self.assertTrue(self.button1 >= self.button1)

        # Same label and priority, should be True
        self.assertTrue(self.button1 >= self.button4)

        # Less priority, should be False
        self.assertFalse(self.button1 >= self.button2)
