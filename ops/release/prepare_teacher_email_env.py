#!/usr/bin/env python3
"""Authorized operator: verify Tencent SMTP and stage a disabled email-login config.
No production deployment, no DNS changes, no credentials in argv or logs.
"""
import argparse
import getpass
import os
from pathlib import Path
import re
import secrets
import smtplib
import ssl
from email.message import EmailMessage

MAILBOX = re.compile(r"[A-Za-z0-9.!#$%&'*+/=?^_\x60{|}~-]{1,64}@[A-Za-z0-9.-]+\.[A-Za-z0-9-]{2,63}")

def mailbox(value):
    value = value.strip()
    if len(value)>254 or not MAILBOX.fullmatch(value) or ".." in value:
        raise ValueError("invalid single mailbox")
    return value

def envquote(value):
    if any(ord(c)<32 or ord(c)==127 for c in value):
        raise ValueError("control character in environment value")
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"').replace("$", "\\$").replace("\x60", "\\\x60") + '"'

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--output", type=Path, required=True, help="new private staging file; must not exist")
    ap.add_argument("--test-recipient", help="optional, explicitly authorized receipt test mailbox")
    args=ap.parse_args()
    if args.output.exists() or args.output.is_symlink():
        raise SystemExit("Refusing to replace existing credentials.")
    user=mailbox(input("Existing dedicated enterprise sender address: "))
    if not user.lower().endswith("@socthink.cn"):
        raise SystemExit("Use a verified sender in the SOC THINK domain.")
    target=mailbox(args.test_recipient) if args.test_recipient else None
    password=getpass.getpass("SMTP client authorization code (not your account password): ")
    if not password or len(password)>256 or any(ord(c)<32 for c in password):
        raise SystemExit("Invalid credential.")
    try:
        with smtplib.SMTP_SSL("smtp.exmail.qq.com",465,timeout=12,context=ssl.create_default_context()) as smtp:
            smtp.ehlo()
            smtp.login(user,password)
            print("SMTP AUTH PASS")
            if target:
                msg=EmailMessage()
                msg["From"]=user; msg["To"]=target
                msg["Subject"]="SOC THINK SMTP configuration test"
                msg.set_content("This is an authorized mail delivery test. It contains no login code or sensitive information.")
                refused=smtp.send_message(msg)
                if refused: raise RuntimeError("recipient rejected")
                print("SMTP accepted test message; verify arrival separately.")
    except Exception:
        raise SystemExit("SMTP authentication or delivery failed; no config written.") from None
    values={
        "AUTH_EMAIL_PROVIDER":"smtp",
        "SMTP_HOST":"smtp.exmail.qq.com",
        "SMTP_PORT":"465",
        "SMTP_SECURE":"true",
        "SMTP_USER":user,
        "SMTP_PASS":password,
        "AUTH_FROM_EMAIL":f"SOC THINK <{user}>",
        "SOCTHINK_AI_TEACHER_EMAIL_CODE_KEY":secrets.token_hex(32),
        "SOCTHINK_AI_TEACHER_EMAIL_ENABLED":"0",
    }
    text="\n".join(k+"="+envquote(v) for k,v in values.items())+"\n"
    flags=os.O_WRONLY|os.O_CREAT|os.O_EXCL|getattr(os,"O_NOFOLLOW",0)
    fd=os.open(args.output,flags,0o600)
    with os.fdopen(fd,"w",encoding="utf-8") as f:
        f.write(text);f.flush();os.fsync(f.fileno())
    print("Private staging configuration created (0600). Teacher email feature remains disabled.")
if __name__=="__main__":
    main()
