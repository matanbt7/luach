# התקנת אפליקציית הבדיקה על סטרימר

> **שימו לב:** זו **לא** אפליקציית הלוח. זו אפליקציית מדידה (שלב 0), שבודקת שהמכשיר מתאים:
> - האם החישוב בטלוויזיה יוצא זהה לבדיקות שלנו
> - האם הטלפון מגיע לטלוויזיה
> - האם האפליקציה עולה לבד אחרי הדלקה
> - מה קורה לשעון בהפסקת חשמל
>
> הקובץ: `apps/android-spike/app/build/outputs/apk/debug/app-debug.apk`. את כלי ההתקנה (adb) כבר התקנתי במחשב הזה.

## שלב 1: להפעיל מצב מפתחים בסטרימר
**Fire TV:**
1. הגדרות ← My Fire TV ← About.
2. ללחוץ 7 פעמים על שם המכשיר עד שמופיע "You are now a developer".
3. לחזור ל-My Fire TV ← Developer Options ← להפעיל **ADB debugging**.
4. כתובת ה-IP נמצאת ב-About ← Network.

**Google TV / Android TV:**
1. הגדרות ← מערכת ← אודות.
2. ללחוץ 7 פעמים על **Android TV OS build**.
3. לחזור להגדרות ← מערכת ← **Developer options**.
4. להפעיל **USB debugging**, ואם יש גם **Wireless debugging** (באנדרואיד 11 ומעלה).
5. כתובת ה-IP נמצאת בהגדרות ← רשת.

## שלב 2: להתחבר מהמחשב (אותה רשת)
**Fire TV** (במקום `192.168.1.50` לרשום את הכתובת של הסטרימר):
```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" connect 192.168.1.50:5555
```
בפעם הראשונה תופיע בטלוויזיה שאלה "Allow USB debugging?". לאשר עם השלט.

**Google TV עם Wireless debugging:**
1. במסך Wireless debugging ללחוץ **Pair device with pairing code**.
2. במסך מופיעים כתובת, פורט וקוד. להריץ את הפקודה עם הכתובת והפורט שמופיעים:
```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" pair 192.168.1.50:37000
```
3. להקליד את הקוד שבמסך.
4. להתחבר עם הפורט **שמוצג במסך Wireless debugging הראשי**, שהוא לא פורט הצימוד:
```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" connect 192.168.1.50:41000
```

## שלב 3: להתקין
```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r "C:\Users\matan\Documents\MAtan\770\apps\android-spike\app\build\outputs\apk\debug\app-debug.apk"
```
כדי שהאפליקציה תעלה לבד אחרי הדלקה, צריך לתת לה הרשאת "הצגה מעל אפליקציות":
```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" shell appops set org.luach.tv.spike SYSTEM_ALERT_WINDOW allow
```

## שלב 4: לבדוק ולרשום
האפליקציה מופיעה ברשימת האפליקציות בשם **Luach TV Spike**.
1. **בדיקה עצמית:** במסך הראשי, בחלק "בדיקה עצמית של המנוע ב-WebView", צריך לצאת **14/14 עבר**.
2. **הטלפון:** לסרוק את ה-QR שבמסך. הדף שנפתח מראה אם שעון הטלוויזיה סוטה משעון הטלפון.
3. **הפעלה מחדש:** לכבות את הסטרימר מהחשמל ולהדליק. האפליקציה צריכה לעלות לבד.
4. **שעון בלי אינטרנט:** לנתק את הרשת, לנתק חשמל לדקה, להדליק, ולבדוק מה השעה שמוצגת.

את התוצאות ממלאים בטבלה שב-[apps/android-spike/README.md](../../apps/android-spike/README.md) ושולחים לי. לפיהן נחליט אילו מכשירים להמליץ לבתי הכנסת.
