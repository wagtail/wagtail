from django.apps import apps
from django.db import transaction
from django.db.models.signals import post_delete, post_save, pre_delete, pre_save

from wagtail.documents import get_document_model
from wagtail.models import Collection, Site
from wagtail.tasks import delete_file_from_storage_task


def post_delete_file_cleanup(instance, **kwargs):
    transaction.on_commit(
        lambda: delete_file_from_storage_task.enqueue(
            instance.file.storage.deconstruct(), instance.file.name
        )
    )


def purge_document_from_cache(document):
    from wagtail.contrib.frontend_cache.utils import purge_urls_from_cache

    if not document.file:
        return

    urls = {document.file.url}

    urls.update(
        site.root_url.removesuffix("/") + document.url
        for site in Site.get_site_root_paths()
    )

    purge_urls_from_cache(urls)


def purge_collection_documents_from_cache(collection):
    from wagtail.contrib.frontend_cache.utils import purge_urls_from_cache

    urls = set()
    root_urls = {path.root_url.removesuffix("/") for path in Site.get_site_root_paths()}

    for document in get_document_model().objects.filter(collection=collection):
        if not document.file:
            continue
        urls.update(root_url + document.url for root_url in root_urls)
        urls.add(document.file.url)

    purge_urls_from_cache(urls)


def purge_replaced_document_file_from_cache(instance, raw, **kwargs):
    if raw or instance._state.adding or instance.pk is None or not instance.file:
        return
    update_fields = kwargs.get("update_fields")
    if update_fields and "file" not in update_fields:
        return

    old_document = get_document_model().objects.filter(pk=instance.pk).first()
    if old_document and old_document.file.name != instance.file.name:
        transaction.on_commit(lambda: purge_document_from_cache(old_document))


def purge_document_from_cache_when_saved(instance, raw, **kwargs):
    if raw:
        return
    update_fields = kwargs.get("update_fields")
    if not update_fields or "collection" in update_fields or "file" in update_fields:
        purge_document_from_cache(instance)


def purge_document_from_cache_when_deleted(instance, **kwargs):
    purge_document_from_cache(instance)


def purge_documents_when_collection_saved_with_restrictions(instance, raw, **kwargs):
    if raw or not instance.get_view_restrictions():
        return
    purge_collection_documents_from_cache(instance)


def register_signal_handlers():
    Document = get_document_model()
    post_delete.connect(post_delete_file_cleanup, sender=Document)

    if apps.is_installed("wagtail.contrib.frontend_cache"):
        pre_save.connect(
            purge_replaced_document_file_from_cache,
            sender=Document,
        )
        post_save.connect(
            purge_document_from_cache_when_saved,
            sender=Document,
        )
        pre_delete.connect(
            purge_document_from_cache_when_deleted,
            sender=Document,
        )
        post_save.connect(
            purge_documents_when_collection_saved_with_restrictions,
            sender=Collection,
        )
