<?php
// ═══════════════════════════════════════════════════════════════
// 🐘 PHP ГҮҮР — chatbot ба таны системийн хооронд
// ═══════════════════════════════════════════════════════════════
//
// АЖИЛЛАХ ЗАРЧИМ:
//   1. Chatbot энэ скриптийг ажиллуулна
//   2. stdin-ээр JSON хүсэлт ирнэ
//   3. Та өөрийн сангаас өгөгдөл татна
//   4. stdout руу JSON хэвлэнэ
//   Дууслаа.
//
// ТУРШИХ (chatbot-гүйгээр):
//   echo '{"operation":"searchCustomer","params":{"query":"99112233"}}' | php bridge.php
//
// CHATBOT-Д БҮРТГЭХ:
//   PUT /api/tenants/<таны-нэр>/connector
//   { "type": "exec", "command": "php", "args": ["/opt/bridge.php"] }
//
// ⚠️ Талбарын нэрээ өөрчлөх шаардлагагүй. Chatbot 200+ түгээмэл
//    нэрийг өөрөө таьна (zeeliin_dun, loan_amount, СуммаКредита…).
//    Танихгүй нэрийг `map` тохиргоогоор зааж өгнө.
// ═══════════════════════════════════════════════════════════════

// ── Таны сангийн тохиргоо ──────────────────────────────────────
const DB_DSN  = 'mysql:host=localhost;dbname=loans;charset=utf8mb4';
const DB_USER = 'chatbot_readonly';   // ⚠️ ЗӨВХӨН УНШИХ эрхтэй байх
const DB_PASS = 'нууц-үг';

// ═══════════════════════════════════════════════════════════════
function reply($data)  { echo json_encode(['ok' => true,  'data'  => $data],
                                          JSON_UNESCAPED_UNICODE); exit(0); }
function fail($msg)    { echo json_encode(['ok' => false, 'error' => $msg],
                                          JSON_UNESCAPED_UNICODE); exit(0); }

$raw = stream_get_contents(STDIN);
$req = json_decode($raw, true);
if (!is_array($req)) fail('Хүсэлт JSON биш байна');

$op     = $req['operation'] ?? '';
$params = $req['params'] ?? [];

try {
    $db = new PDO(DB_DSN, DB_USER, DB_PASS, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
    ]);
} catch (Exception $e) {
    // ⚠️ Алдааг НУУХГҮЙ. Хоосон буцаавал chatbot жинхэнэ харилцагчид
    //    "та манай харилцагч биш" гэж ХУДЛА хэлнэ.
    fail('Өгөгдлийн санд холбогдож чадсангүй: ' . $e->getMessage());
}

switch ($op) {

    // ─────────────────────────────────────────────────────────
    // 1. Харилцагч хайх — утас / регистр / кодоор
    // ─────────────────────────────────────────────────────────
    case 'searchCustomer': {
        $q = trim((string)($params['query'] ?? ''));
        if ($q === '') reply(null);

        // ⚠️ ЗААВАЛ параметрээр дамжуулна — SQL injection-оос хамгаална
        $st = $db->prepare("
            SELECT id            AS customer_id,
                   ovog_ner      AS name,
                   register      AS register_number,
                   utas          AS phone,
                   angilal       AS classification
            FROM   kharitsagch
            WHERE  utas = :q OR register = :q OR id = :q
            LIMIT  1
        ");
        $st->execute([':q' => $q]);
        $row = $st->fetch();

        reply($row ?: null);      // олдоогүй бол null — хоосон объект БИШ
    }

    // ─────────────────────────────────────────────────────────
    // 2. Тухайн харилцагчийн БҮХ зээл
    // ─────────────────────────────────────────────────────────
    case 'customerLoans': {
        $cid = (string)($params['customerId'] ?? '');
        if ($cid === '') reply([]);

        $st = $db->prepare("
            SELECT z.dugaar             AS loan_number,
                   z.kharitsagch_id     AS customer_id,
                   z.dun                AS amount,
                   z.uldegdel           AS remaining_balance,
                   z.saryn_tulbur       AS monthly_payment,
                   z.huu                AS monthly_rate,
                   z.hugatsaa_sar       AS total_months,
                   z.tulsun_sar         AS paid_months,
                   z.hetersen_honog     AS overdue_days,
                   z.angilal            AS classification,
                   z.toluv              AS status,
                   z.olgoson_ognoo      AS start_date,
                   z.duusah_ognoo       AS due_date,
                   z.daraagiin_ognoo    AS next_payment_date,
                   z.bank               AS payment_bank
            FROM   zeel z
            WHERE  z.kharitsagch_id = :cid
            ORDER  BY z.olgoson_ognoo DESC
        ");
        $st->execute([':cid' => $cid]);

        reply($st->fetchAll());   // зээлгүй бол хоосон массив — алдаа БИШ
    }

    // ─────────────────────────────────────────────────────────
    // 3. Нэг зээлийн дэлгэрэнгүй (заавал биш)
    // ─────────────────────────────────────────────────────────
    case 'loanDetail': {
        $ln = (string)($params['loanNumber'] ?? '');
        $st = $db->prepare("SELECT * FROM zeel WHERE dugaar = :ln LIMIT 1");
        $st->execute([':ln' => $ln]);
        reply($st->fetch() ?: null);
    }

    // ─────────────────────────────────────────────────────────
    // 4. Байгууллагын дүрэм журам (МАШ ЧУХАЛ, заавал биш)
    // ─────────────────────────────────────────────────────────
    // Энд бичсэн дүрмээр chatbot хариулна. Бичээгүй зүйлийг
    // chatbot ЗОХИОХГҮЙ — "байгууллагаас тодруулна уу" гэж хэлнэ.
    case 'organization': {
        reply([
            'name' => 'Жишээ Зээл ХХК',
            'products' => [
                ['name' => 'Хэрэглээний зээл', 'monthly_rate' => 2.5,
                 'min_amount' => 100000, 'max_amount' => 10000000,
                 'min_months' => 3, 'max_months' => 24]
            ],
            'policies' => [
                'age.min'                   => 21,
                'age.max'                   => 60,
                'extension.maxOverdueDays'  => 30,
                'extension.maxTimes'        => 2,
                'penalty.dailyPercent'      => 0.5,
                'payment.accounts'          => [
                    ['bank' => 'Хаан банк', 'account' => '5xxxxxxxxx',
                     'name' => 'Жишээ Зээл ХХК']
                ]
            ]
        ]);
    }

    // ─────────────────────────────────────────────────────────
    // 5. Бичих үйлдлүүд (заавал биш)
    // ─────────────────────────────────────────────────────────
    // Бичих эрх өгөхгүй бол эдгээрийг хийхгүй байж болно.
    // Тэр тохиолдолд хүсэлт chatbot-ийн санд бүртгэгдэж,
    // таны ажилтан админ хуудаснаас харна — алдагдахгүй.
    case 'submitExtension': {
        $st = $db->prepare("
            INSERT INTO sungalt_husel (zeel_dugaar, sar, shaltgaan, suvag, ognoo)
            VALUES (:ln, :m, :r, :ch, NOW())
        ");
        $st->execute([
            ':ln' => $params['loan_number'] ?? '',
            ':m'  => $params['months'] ?? 1,
            ':r'  => $params['reason'] ?? '',
            ':ch' => $params['channel'] ?? 'chatbot'
        ]);
        reply(['success' => true, 'reference' => $db->lastInsertId(),
               'status' => 'pending']);
    }

    case 'health':
        $db->query('SELECT 1');
        reply(['status' => 'ok']);

    default:
        fail("Танихгүй үйлдэл: $op");
}
