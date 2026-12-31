(custom_image_model)=

# Custom image models

The `Image` model can be customized, allowing additional fields to be added
to images.

To do this, you need to add two models to your project:

- The image model itself that inherits from `wagtail.images.models.AbstractImage`. This is where you would add your additional fields
- The renditions model that inherits from `wagtail.images.models.AbstractRendition`. This is used to store renditions for the new model.

Here's an example:

```python
# models.py
from django.db import models

from wagtail.images.models import Image, AbstractImage, AbstractRendition


class CustomImage(AbstractImage):
    # Add any extra fields to image here

    # To add a caption field:
    # caption = models.CharField(max_length=255, blank=True)

    admin_form_fields = (
        Image.admin_form_fields
        + (
            # Then add the field names here to make them appear in the form:
            # 'caption',
        )
    )

    @property
    def default_alt_text(self):
        # Force editors to add specific alt text if description is empty.
        # Do not use image title which is typically derived from file name.
        return getattr(self, "description", None)


class CustomRendition(AbstractRendition):
    image = models.ForeignKey(
        CustomImage, on_delete=models.CASCADE, related_name="renditions"
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("image", "filter_spec", "focal_point_key"),
                name="unique_rendition",
            )
        ]
```

Then set the `WAGTAILIMAGES_IMAGE_MODEL` setting to point to it:

```python
WAGTAILIMAGES_IMAGE_MODEL = "images.CustomImage"
```

## Migrating from the builtin image model

When changing an existing site to use a custom image model, no images will
be copied to the new model automatically. Copying old images to the new
model would need to be done manually with a
{ref}`data migration <django:data-migrations>`.

Any templates that reference the builtin image model will still continue to
work as before but would need to be updated in order to see any new images.

(custom_image_model_referring_to_image_model)=

## Referring to the image model

```{eval-rst}
.. module:: wagtail.images

.. autofunction:: get_image_model

.. autofunction:: get_image_model_string
```

## Storing renditions separately

By default, Wagtail stores original images and their renditions using Django's default storage.
You can store renditions separately without defining a custom image model.
For example, to keep originals on the default storage and save renditions on a local disk, add a `renditions` alias to your existing [`STORAGES`](inv:django#STORAGES) dictionary in `settings.py`:

```python
STORAGES["renditions"] = {
    "BACKEND": "django.core.files.storage.FileSystemStorage",
    "OPTIONS": {
        "location": "/var/www/renditions",
        "base_url": "/renditions/",
    },
}
WAGTAILIMAGES_RENDITION_STORAGE = "renditions"
```

Configure your web server to serve `/var/www/renditions/` at `/renditions/`.
For example, a rendition named `images/photo.width-400.jpg` has the URL `/renditions/images/photo.width-400.jpg`.

To use a remote backend such as one provided by [django-storages](https://django-storages.readthedocs.io/), configure the alias with that backend's settings instead.
See [](wagtailimages_rendition_storage) and [](user_uploaded_files).

(custom_image_model_upload_location)=

## Overriding the upload location

To change the file path within a storage backend, override `get_upload_to` on your custom `Image` model for originals or your custom `Rendition` model for renditions.

```{eval-rst}
.. automodule:: wagtail.images.models
    :no-index:

.. class:: AbstractImage
    :no-index-entry:

    .. automethod:: get_upload_to

.. class:: AbstractRendition
    :no-index-entry:

    .. automethod:: get_upload_to
```

Refer to the Django [`FileField.upload_to`](django.db.models.FileField.upload_to) function to further understand how the function works.
