from django.test import TestCase

from wagtail.actions.publish_revision import PublishPermissionError
from wagtail.test.testapp.models import FullFeaturedSnippet
from wagtail.test.utils import WagtailTestUtils


class TestPublishRevisionAction(WagtailTestUtils, TestCase):
    def setUp(self):
        self.user = self.create_superuser(username="admin")
        self.snippet = FullFeaturedSnippet.objects.create(text="Live")

    def test_publish(self):
        revision = self.snippet.save_revision()
        revision.publish(user=self.user)
        self.snippet.refresh_from_db()
        self.assertEqual(self.snippet.live_revision, revision)

    def test_publish_denied_for_instance_raises_error(self):
        self.snippet.text = "[DENY publish] Draft"
        revision = self.snippet.save_revision()
        with self.assertRaisesMessage(
            PublishPermissionError,
            "You do not have permission to publish this object.",
        ):
            revision.publish(user=self.user)
        self.snippet.refresh_from_db()
        self.assertIsNone(self.snippet.live_revision)
