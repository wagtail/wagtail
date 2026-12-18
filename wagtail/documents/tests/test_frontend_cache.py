from django.core.files.base import ContentFile
from django.test import TestCase, override_settings

from wagtail.contrib.frontend_cache.backends.dummy import DummyBackend
from wagtail.documents import get_document_model
from wagtail.models import Collection, Site
from wagtail.test.utils import PageFixturesMixin


@override_settings(
    WAGTAILFRONTENDCACHE={
        "dummy": {
            "BACKEND": "wagtail.contrib.frontend_cache.backends.dummy.DummyBackend",
        },
    },
)
class DocumentCacheInvalidationTestCase(PageFixturesMixin, TestCase):
    fixtures = ["test.json"]

    def setUp(self):
        self.document = get_document_model().objects.get(id=1)
        self.document.file = ContentFile("Content", name="example.txt")
        self.document.save()
        DummyBackend.reset()

    def get_expected_urls(self, document):
        urls = {document.file.url}
        urls.update(
            site.root_url.removesuffix("/") + document.url
            for site in Site.objects.all()
        )
        return urls

    def test_resave_document_purges(self):
        with self.captureOnCommitCallbacks(execute=True):
            self.document.save()

        self.assertEqual(set(DummyBackend.urls), self.get_expected_urls(self.document))

    def test_delete_document_purges(self):
        expected_urls = self.get_expected_urls(self.document)

        with self.captureOnCommitCallbacks(execute=True):
            self.document.delete()

        self.assertEqual(set(DummyBackend.urls), expected_urls)

    def test_replace_document_file_purges_old_and_new_urls(self):
        old_urls = self.get_expected_urls(self.document)
        self.document.file = ContentFile("Another document", name="replaced.txt")

        with self.captureOnCommitCallbacks(execute=True):
            self.document.save()

        new_urls = self.get_expected_urls(self.document)
        self.assertNotEqual(old_urls, new_urls)
        self.assertEqual(set(DummyBackend.urls), old_urls | new_urls)

    def test_save_with_update_fields_collection_purges(self):
        with self.captureOnCommitCallbacks(execute=True):
            self.document.save(update_fields=["collection"])

        self.assertEqual(set(DummyBackend.urls), self.get_expected_urls(self.document))

    def test_save_with_unrelated_update_fields_doesnt_purge(self):
        self.document.title = "New title"

        with self.captureOnCommitCallbacks(execute=True):
            self.document.save(update_fields=["title"])

        self.assertEqual(DummyBackend.urls, [])


@override_settings(
    WAGTAILFRONTENDCACHE={
        "dummy": {
            "BACKEND": "wagtail.contrib.frontend_cache.backends.dummy.DummyBackend",
        },
    },
)
class CollectionCacheInvalidationTestCase(PageFixturesMixin, TestCase):
    fixtures = ["test.json"]

    def setUp(self):
        DummyBackend.reset()

    def test_save_collection_with_restrictions_purges_documents(self):
        collection = Collection.objects.get(name="Password protected")
        document = get_document_model().objects.first()
        document.collection = collection
        document.save()

        DummyBackend.reset()

        with self.captureOnCommitCallbacks(execute=True):
            collection.save()

        self.assertIn(document.file.url, DummyBackend.urls)

    def test_save_collection_without_restrictions_doesnt_purge(self):
        collection = Collection.objects.first()
        self.assertFalse(collection.get_view_restrictions().exists())

        with self.captureOnCommitCallbacks(execute=True):
            collection.save()

        self.assertEqual(DummyBackend.urls, [])
