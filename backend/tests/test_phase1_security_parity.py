"""FastAPI parity test for Phase 1 security checks formerly in server/tests/phase1_security.test.js.

(Checks #1 register ignores role=ADMIN, #3 impossible travel logs spatial_fraud_logs,
and #5 auth rate limit 429 are already covered in test_step2_3_auth.py & test_step2_4_live.py.
This covers #2: admin reset-password rejects weak passwords and accepts strong ones.)
"""

import pytest
from pydantic import ValidationError

from app.schemas.admin import ResetPasswordRequest


@pytest.mark.parametrize("weak", ["", "123456", "password", "Password1", "password1!"])
def test_admin_reset_password_rejects_weak_passwords(weak: str):
    with pytest.raises(ValidationError):
        ResetPasswordRequest(new_password=weak)


def test_admin_reset_password_accepts_strong_password():
    req = ResetPasswordRequest(new_password="StrongPassword1!")
    assert req.new_password == "StrongPassword1!"
