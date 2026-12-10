# Könyvjelző

Közös olvasólista Docker Swarmban. A webes felületen cím és szerző alapján könyvet vehetsz fel, válthatsz az olvasási állapotok között, és szűrheted a listát. Az adatokat PostgreSQL tárolja.

## Architektúra

~~~mermaid
flowchart LR
    Browser["Böngésző"] -->|"HTTP :8080"| Web
    Browser -->|"HTTPS"| Tunnel["Cloudflare Quick Tunnel"]
    Tunnel -->|"web overlay"| Web
    subgraph Swarm["Egynode-os Docker Swarm"]
        Web["web · Nginx · 1 replika"] -->|"web overlay · api:8000"| API["api · Flask + Gunicorn · 2 replika"]
        API -->|"belső data overlay · db:5432"| DB["db · PostgreSQL 17 · 1 replika"]
        DB --> Volume[("db_data volume")]
    end
~~~

| Szolgáltatás | Feladat |
| --- | --- |
| web | A felület kiszolgálása és a böngésző azonos originről érkező /api/ kéréseinek továbbítása. |
| api | Bemenet-ellenőrzés, könyvek listázása és felvétele, olvasási állapot mentése. Az API-replikák közös adatbázist érnek el. |
| db | Tartós PostgreSQL-tároló. A Docker volume a konyvjelzo_db címkével megjelölt node-hoz tartozik. |

Csak a webszolgáltatás 8080-as portja publikált. Az API és az adatbázis szolgáltatásnéven érhető el a megfelelő overlay hálózaton. Mindhárom szolgáltatáshoz healthcheck és újraindítási szabály tartozik.

A jelszavakat a Swarm Docker secretként csatolja. Az API külön PostgreSQL-szerepkörrel fut, amely olvashatja a könyveket, új könyvet vehet fel, és módosíthatja az olvasási állapotot. A node címkéje a helyi volume-hoz rögzíti az adatbázist.

## Telepítés

Előfeltétel egy futó, Swarm módot támogató Docker Engine, valamint a helyi 5000-es és 8080-as port. Az alábbi parancsokat a repository gyökerében, a Swarm menedzserén futtasd. Az első parancs új Swarmhoz kell.

~~~bash
docker swarm init
docker node ls
docker node update --label-add konyvjelzo_db=true "$(docker node inspect self --format '{{.ID}}')"
~~~

A helyi registry egyetlen node-os telepítéshez elegendő. A 127.0.0.1-es cím a registry portját a helyi gépre korlátozza.

~~~bash
docker run -d --name konyvjelzo-registry --restart unless-stopped \
  -p 127.0.0.1:5000:5000 -v konyvjelzo_registry:/var/lib/registry registry:3.0.0
curl --fail http://127.0.0.1:5000/v2/

export IMAGE_REGISTRY=127.0.0.1:5000
export IMAGE_TAG=1.0.0

docker build -t "$IMAGE_REGISTRY/konyvjelzo-web:$IMAGE_TAG" ./web
docker build -t "$IMAGE_REGISTRY/konyvjelzo-api:$IMAGE_TAG" ./api
docker push "$IMAGE_REGISTRY/konyvjelzo-web:$IMAGE_TAG"
docker push "$IMAGE_REGISTRY/konyvjelzo-api:$IMAGE_TAG"
~~~

Az image-ek a registryből kerülnek a stackbe. Több node esetén minden node számára elérhető registrycímet adj meg az IMAGE_REGISTRY változóban. Hitelesített registry esetén jelentkezz be a Docker CLI-vel és használd a deploy --with-registry-auth kapcsolóját. [Docker Swarm stack-telepítés](https://docs.docker.com/engine/swarm/stack-deploy/)

Az alábbi két jelszógeneráló parancsot egyszer futtasd, üres adatbázis első indítása előtt. A db/init.sh az üres volume első indításakor hozza létre a táblát és az API szerepkörét.

~~~bash
openssl rand -hex 32 | docker secret create konyvjelzo_db_password -
openssl rand -hex 32 | docker secret create konyvjelzo_app_password -

docker stack config -c stack.yml
docker stack deploy -c stack.yml konyvjelzo
docker stack services konyvjelzo
docker stack ps konyvjelzo
~~~

Várd meg a web 1/1, az api 2/2 és a db 1/1 állapotot, majd nyisd meg a [helyi alkalmazást](http://localhost:8080/). Az [API állapotvégpontja](http://localhost:8080/api/health) az adatbázis lekérdezése után ad vissza {"status":"ok"} értéket.

### Újratelepítés a bemutatógépen

A bemutatógépen az alábbi paranccsal telepítsd újra a stacket, hogy a helyreállított PostgreSQL-kötet csatolva maradjon. Új környezetben a fenti alaptelepítés a stack nevéből képezi a kötet nevét.

~~~bash
DB_VOLUME_NAME=konyvjelzo_db_data_restored_20261210 docker stack deploy -c stack.yml konyvjelzo
~~~

A 2026. december 10-i helyreállításkor három könyvet mentettem ki az eredeti kötet másolatából. Frissen inicializált kötetre töltöttem vissza az adatokat. Az ellenőrzéskor egyezett a sorok száma és a tartalmukból számolt ellenőrző összeg.

## Nyilvános demó

[Könyvjelző megnyitása HTTPS-en](https://proteins-url-dow-buffalo.trycloudflare.com/)

A Quick Tunnel a stack web overlay hálózatán éri el az Nginxet. A tunnel külön segédkonténer. A stack három alkalmazásszolgáltatása önállóan működik.

~~~bash
docker run -d --name konyvjelzo-tunnel --network konyvjelzo_web \
  cloudflare/cloudflared:2026.8.0 tunnel --no-autoupdate --protocol http2 --url http://konyvjelzo_web:8080
docker logs konyvjelzo-tunnel
~~~

A naplóban megjelenő https://…trycloudflare.com címet ellenőrizd böngészőben. Az URL ideiglenes. A bemutató alatt a Swarmnak és a tunnelnek futnia kell. Új tunnelhez távolítsd el a leállított segédkonténert a docker rm konyvjelzo-tunnel paranccsal, majd indítsd újra a fenti docker run parancsot, és add meg a naplóban megjelenő új URL-t. A bemutató után a docker stop konyvjelzo-tunnel leállítja a nyilvános elérést. [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)

## Tesztek és élő bemutató

1. Nyisd meg az alkalmazást. Vegyél fel egy próbakönyvet, jelöld olvasottnak, töltsd újra az oldalt, és ellenőrizd a címet és az olvasási állapotot.
2. Mutasd meg a három szolgáltatást a docker stack services konyvjelzo paranccsal. Magyarázd el, hogyan jut el a böngésző kérése a webszolgáltatástól az API-n át az adatbázisig.
3. Skálázd az API-t 2-ről 3 replikára. Ellenőrizd a 3/3 állapotot.

   ~~~bash
   docker service scale konyvjelzo_api=3
   docker service ps konyvjelzo_api
   ~~~

4. Állíts le egy helyi API task-konténert a docker stop paranccsal. Azonosítsd a leállt taskot és az új, futó taskot. Ellenőrizd a 3/3 állapotot és az API-t.

   ~~~bash
   docker ps --filter label=com.docker.swarm.service.name=konyvjelzo_api
   docker stop <a-kiválasztott-konténer-azonosítója>
   docker service ps konyvjelzo_api
   docker stack services konyvjelzo
   curl --fail http://localhost:8080/api/health
   ~~~

5. Jegyezd fel a PostgreSQL task azonosítóját, majd hozasd létre újra a konténert. Ellenőrizd az új taskot, és olvasd vissza ugyanazt a könyvet.

   ~~~bash
   docker service ps konyvjelzo_db
   docker service update --force konyvjelzo_db
   docker service ps konyvjelzo_db
   curl --fail http://localhost:8080/api/books
   ~~~

6. Nyisd meg a nyilvános HTTPS URL-t lehetőleg mobilinternetről. Jegyezd fel az ellenőrzés idejét és a használt hálózatot.

A skálázási próba után állítsd vissza a két alapreplikát a docker service scale konyvjelzo_api=2 paranccsal. Ismételt stack deploy esetén a stack.yml szerinti replikaszám áll vissza.

## Beadási dokumentáció

[Könyvjelző – Docker Swarm projekt (PDF)](output/pdf/Konyvjelzo-Docker-Swarm.pdf)

| A kiírás értékelési szempontja | Max. pont | Ellenőrizhető beadási elem |
| --- | ---: | --- |
| Működő alkalmazás, három service | 20 | Könyv felvétele, listázása, állapotváltás. Web, API és PostgreSQL. |
| Dockerfile-ok, image-ek, stack-telepítés | 25 | Két saját Dockerfile, verziózott image-ek, registry és stack.yml. |
| Hálózat, adattárolás és biztonság | 15 | Két overlay hálózat, PostgreSQL volume, Docker secrets és korlátozott API-szerepkör. |
| Skálázás, helyreállítás és tesztek | 15 | API skálázása, task pótlása, adatbáziscsere és adat-visszaolvasás a PDF-ben. |
| Nyilvános internetes elérhetőség | 10 | TryCloudflare HTTPS URL, böngészős ellenőrzés. |
| Dokumentáció és bemutató | 15 | Architektúra, telepítési útmutató, PDF és élő bemutató menete. |
| **Összesen** | **100** | |

## Korlátok

- Az egynode-os próba konténerhiba után igazolja a task helyreállását. A menedzser, a hálózata és az adatbázis helyi volume-ja szükséges a működéshez.
- A nyilvános demó közös listáját bárki szerkesztheti a link birtokában. A felület a legutóbbi 100 könyvet listázza. Csak próbaadatokat használj.
- A lokális volume megőrzi az adatokat az adatbázis-konténer újralétrehozásakor. Az adatbázis azonos kötetet és hozzá tartozó jelszavakat igényel.
