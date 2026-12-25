// Sign-in screen inside the Zepp app
const row = { margin: "14px 0", padding: "10px 14px", border: "1px solid #ccc", borderRadius: "10px" };
const button = { display: "block", width: "100%", margin: "16px 0", padding: "12px", borderRadius: "24px", fontSize: "16px" };
const note = { display: "block", fontSize: "14px", lineHeight: "20px", margin: "8px 0", color: "#666" };

AppSettingsPage({
  build(props) {
    const s = props.settingsStorage;
    let session = null;
    try {
      session = JSON.parse(s.getItem("session") || "null");
    } catch (err) {}
    const status = s.getItem("status") || "";
    const field = (key, label, placeholder, secret) => {
      const value = s.getItem(key) || "";
      return View({ style: row }, [
        // Shows what was typed without showing the secret itself
        ...(secret && value ? [Text({ style: { ...note, color: "#1f6f43" } }, "נשמר ✓ " + value.length + " תווים")] : []),
        TextInput({
          label,
          // Secrets are never shown again, so a new paste always replaces the old one
          placeholder,
          value: secret ? "" : value,
          onChange: (v) => {
            if (v || !secret) s.setItem(key, v);
          },
        }),
      ]);
    };

    const items = [Text({ paragraph: true, style: { display: "block", fontSize: "20px", fontWeight: "bold" } }, "Watch Chats 7")];
    if (status) items.push(Text({ paragraph: true, style: { ...note, color: "#1f6f43", fontSize: "16px" } }, status));

    if (session && session.key) {
      items.push(Text({ paragraph: true, style: note }, "חשבון: " + session.user));
      const news = s.getItem("news");
      if (news) items.push(Text({ paragraph: true, style: note }, news));
      items.push(
        Button({
          label: "התנתק",
          style: { ...button, background: "#b3412e", color: "white" },
          onClick: () => s.setItem("do_logout", String(Date.now())),
        })
      );
    } else {
      if (!session) {
        items.push(field("f_user", "שם משתמש או אימייל של Beeper", "name@example.com", false));
        items.push(field("f_pass", "סיסמה של Beeper", "", true));
      }
      items.push(field("f_key", "קוד שחזור (Recovery Key)", "EsTc ...", true));
      items.push(
        Button({
          label: "התחבר",
          style: { ...button, background: "#1f8f4e", color: "white" },
          onClick: () => s.setItem("do_login", String(Date.now())),
        })
      );
      if (session) {
        items.push(
          Button({
            label: "התחל מחדש",
            style: button,
            onClick: () => s.setItem("do_logout", String(Date.now())),
          })
        );
      }
      items.push(
        Text(
          { paragraph: true, style: note },
          "הפרטים נשלחים רק ל-Beeper. הסיסמה וקוד השחזור נמחקים אחרי ההתחברות, ובטלפון נשמר רק מפתח לקריאת הצ'אטים."
        )
      );
    }
    return View({ style: { padding: "20px", direction: "rtl" } }, items);
  },
});
