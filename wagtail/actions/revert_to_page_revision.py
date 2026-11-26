from wagtail.actions.revert_to_revision import (
    RevertToRevisionAction,
    RevertToRevisionPermissionError,
)


class RevertToPageRevisionError(RuntimeError):
    """
    Raised when the revision revert cannot be performed for data reasons.
    """

    pass


class RevertToPageRevisionPermissionError(RevertToRevisionPermissionError):
    """
    Raised when the revision revert cannot be performed due to insufficient permissions.
    """

    pass


class RevertToPageRevisionAction(RevertToRevisionAction):
    permission_error_class = RevertToPageRevisionPermissionError

    def user_has_permission(self):
        if not super().user_has_permission():
            return False
        return self.instance.permissions_for_user(self.user).can_edit()

    def check(self, skip_permission_checks=False):
        if self.instance.alias_of_id:
            raise RevertToPageRevisionError(
                "Revisions are not required for alias pages as they are an exact copy of another page."
            )
        super().check(skip_permission_checks=skip_permission_checks)
