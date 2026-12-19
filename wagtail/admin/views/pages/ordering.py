import swapper
from django.core.exceptions import PermissionDenied
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.views import View

from wagtail.admin.views.pages.listing import apply_explorer_page_queryset_hooks

Page = swapper.load_model("wagtailcore", "Page")


class SetPagePositionView(View):
    def post(self, request, page_to_move_id, *args, **kwargs):
        page_to_move = get_object_or_404(Page, id=page_to_move_id)
        parent_page = page_to_move.get_parent()

        if not parent_page.permissions_for_user(request.user).can_reorder_children():
            raise PermissionDenied

        # The position refers to the list shown in the explorer, so apply the
        # same hooks here. The explorer gives hooks the specific page.
        children = list(
            apply_explorer_page_queryset_hooks(
                parent_page.specific, parent_page.get_children(), request
            )
        )

        # A hidden page was not in the list the editor saw, so leave it alone
        if page_to_move not in children:
            return HttpResponse("")

        # Get position parameter
        position = request.GET.get("position", None)

        # Find page that's already in this position
        position_page = None
        if position is not None:
            try:
                position = int(position)
                if position >= 0:
                    position_page = children[position]
            except (IndexError, ValueError):
                pass  # No page in this position

        # Move page

        # any invalid moves *should* be caught by the permission check above,
        # so don't bother to catch InvalidMoveToDescendant

        if position_page:
            # If the page has been moved to the right, insert it to the
            # right. If left, then left.
            old_position = children.index(page_to_move)
            if position < old_position:
                page_to_move.move(position_page, pos="left", user=request.user)
            elif position > old_position:
                page_to_move.move(position_page, pos="right", user=request.user)
        else:
            # Move page to end
            page_to_move.move(parent_page, pos="last-child", user=request.user)

        return HttpResponse("")
