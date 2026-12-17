# Hemma

Rita ditt hem i 2D och 3D – och styr det smarta hemmet från samma ställe.

- **Bygg:** rum, väggar, dörrar, fönster (rullgardin/persienn), kök, möbler, belysning, media, utomhus. Mått och färger per sak. Bakgrundsbild med kalibrering.
- **Styr:** lampor (ljusstyrka), dörrar/portar (öppen/stängd), gardiner, TV/högtalare, scener.
- **Foto:** 📷 i 3D räknar fram en realistisk bild av vyn (path tracing i webbläsaren: riktigt ljus, skuggor, speglingar), dag eller kväll med de lampor som är tända. Spara som PNG.
- **Koppling:** Home Assistant (WebSocket-API) som nav för Apple Home, Homey, Hue, IKEA, Sonos m.fl.

Kör: valfri statisk webbserver, t.ex. `python3 -m http.server` och öppna http://localhost:8000. Ingen byggprocess; Three.js laddas från CDN.
Data sparas i webbläsaren (localStorage) och kan sparas/öppnas som fil.

## Smarta prylar och Zigbee-nätet

- Under **Lägg till → 📡 Smarta prylar** finns koordinator, uttag, dörr-/fönstergivare, rörelsegivare, temperaturgivare, rullgardinsmotor och knapp. På ritningen visas varje pryl som en ring med sin status live från Home Assistant (till exempel Stängd, 4,3 °C eller På · 12 W).
- **📡 Zigbee** uppe till höger visar nätet på ritningen. En tjock pil går från varje batteripryl till den pryl den pratar via, med signalen (LQI) i färg. Streckade linjer visar uttag och koordinator som hör varandra. Panelen listar alla prylar. **📍 Placera** sätter en pryl som saknar plats på kartan och kopplar den till rätt entitet.
- **🔄 Skanna nätet** frågar Zigbee2MQTT efter en ny nätkarta (`zigbee2mqtt/bridge/request/networkmap`). Allt går genom Home Assistant: MQTT via WebSocket (`mqtt/subscribe` och `mqtt.publish`). Därför måste nyckeln skapas med ett administratörskonto. Den senaste kartan sparas i webbläsaren.
- En rullgardinsmotor kan kopplas till sitt fönster. Då visar 3D exakt hur långt gardinen är nere.
- Home Assistant på `http://` fungerar bara när Hemma också körs på `http://`, till exempel http://localhost:8000 på Macen.

## Gå runt i hemmet

Klicka på ett rum och sedan på **🧍 Gå in** uppe till höger. Du står då i rummet i ögonhöjd.

- **W A S D** eller **pilarna** = gå. **Shift** = gå snabbare.
- **Dra med musen** = titta runt.
- **Klicka på golvet** eller på den lilla **kartan** nere till höger = gå dit. Vägen hittas själv, genom dörrarna.
- Väggar stoppar dig, dörrar går att gå igenom. Möbler går du igenom.
- **Q** och **E** eller **mushjulet** = sänk och höj ögonhöjden (t.ex. för att se som ett barn eller titta över skåpen).
- **Klicka på en soffa, stol, fåtölj, bänk eller säng** = sätt dig eller lägg dig där. Listan **🪑 Sätt dig / lägg dig** ovanför kartan hoppar direkt till en plats. Gå med W A S D för att resa dig.
- **Esc** eller **🚪 Gå ut** = tillbaka.

Gå runt fungerar även när ett alternativ visas. Det är gjort för datorn, inte för mobilen.

## Alternativ (t.ex. "Sovrum A")

Hemmet har en **bas**, alltså hur det ser ut idag, och kan ha **alternativ** för att prova idéer. Ett alternativ sparar bara det som skiljer sig från basen. Om basen ändras följer alternativen med.

- I Bygg-läget finns raden **Visa: Idag · Sovrum A · …** under verktygen. Klicka för att växla. Alternativ för samma rum byter av varandra, medan alternativ för olika rum (t.ex. Sovrum A och Kök B) kan visas samtidigt.
- Allt du ändrar medan ett alternativ visas sparas i alternativet, aldrig i basen. Ångra fungerar som vanligt.
- **＋ Nytt** skapar ett tomt alternativ för ett rum. **⬆ Från fil** lägger till ett alternativ som Claude har gjort (en `.hemma-alt.json`-fil). **✏️** byter namn och **🗑** tar bort det alternativ som visas.
- Styr-läget visar alltid basen.
- En alternativfil kan, utöver möbler och väggar, ange `paint` (måla ett rums alla väggsidor) och `roomProps` (golv och takfärg för ett rum). Då fungerar den även om väggarna har fått nya id.

## Synk mellan dina enheter

Husen kan följa med mellan arbetsdatorn, hemdatorn och mobilen. De sparas som filen `hemma.json` i ett **privat** GitHub-repo som bara du kan läsa. Varje enhet har kvar en egen kopia i webbläsaren. Därför fungerar appen även utan nät och synkar när nätet kommer tillbaka. Varje sparning blir en version i repot, så det går att gå tillbaka till ett äldre läge.

**Första gången (en gång, på arbetsdatorn där huset finns):**
1. Skapa ett nytt repo på https://github.com/new, till exempel `hemma-data`. Välj **Private**.
2. Skapa en nyckel på https://github.com/settings/personal-access-tokens/new:
   - *Repository access:* **Only select repositories** och välj `hemma-data`.
   - *Permissions → Repository permissions → Contents:* **Read and write**.
   - *Expiration:* välj till exempel ett år och skriv upp när den går ut.
3. Öppna Hemma, klicka på **☁️ Synk mellan enheter** i vänstermenyn och klistra in repot (`Kimmen1993/hemma-data`) och nyckeln.
   Klicka på **Koppla**. Huset laddas upp, och det här är flytten av ditt befintliga hus.

**Logga in på en ny enhet:**
- **Mobil:** På en dator som redan är kopplad öppnar du ☁️ Synk mellan enheter och klickar på **Koppla mobil (QR)**. Skanna QR-koden med mobilens kamera och välj **Hämta från GitHub**.
- **Annan dator:** Klicka på **Kopiera länk** på en kopplad enhet och öppna länken på den nya enheten, till exempel via AirDrop. Du kan också klistra in repo och nyckel för hand som i steg 3.
- Det som redan fanns på den nya enheten sparas som reservkopia. Välj **Behåll båda** om du vill lägga ihop husen.

**Bra att veta:**
- **Var nyckeln sparas:** Bara i webbläsaren på varje enhet, aldrig i koden. QR-koden och länken innehåller nyckeln, så visa dem inte för andra.
- **Om något läcker:** Ta bort nyckeln på GitHub under *Settings → Developer settings → Fine-grained tokens*. Skapa en ny och koppla om enheterna.
- **Två enheter samtidigt:** Ändringar slås ihop per vägg, möbel, rum och hem. Har samma sak ändrats på båda enheterna gäller den enhet som sparar sist, och du får en notis.
- **Hur ofta:** Ändringar skickas cirka 6 sekunder efter att du har slutat ändra. Andra enheter hämtar dem inom cirka 20 sekunder, eller direkt när du går tillbaka till fliken.
- **Det som inte synkas:** Home Assistant-adressen och dess nyckel stannar på varje enhet.
- **Styrningen:** Lampor och andra prylar styrs som vanligt i Homey-appen, som har egna användare för hushållet.

