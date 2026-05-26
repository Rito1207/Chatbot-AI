require('dotenv').config();

const LOAN_KNOWLEDGE = {
  orgName: process.env.ORGANIZATION_NAME || 'Манай Зээлийн Газар',
  loanTypes: [
    {
      name: 'Хэрэглээний зээл',
      amount: '100,000 - 5,000,000 ₮',
      duration: '3 - 24 сар',
      rate: 'Сарын 2.5%',
      requirements: ['18 нас хүрсэн', 'Орлогын баримт', 'Иргэний үнэмлэх'],
      process: '1-3 ажлын өдөр'
    },
    {
      name: 'Бизнесийн зээл',
      amount: '1,000,000 - 50,000,000 ₮',
      duration: '6 - 60 сар',
      rate: 'Сарын 2%',
      requirements: ['Бизнесийн гэрчилгээ', '6 сарын данс', 'Барьцаа хөрөнгө'],
      process: '3-5 ажлын өдөр'
    },
    {
      name: 'Цалингийн зээл',
      amount: '100,000 - 3,000,000 ₮',
      duration: '1 - 12 сар',
      rate: 'Сарын 2%',
      requirements: ['Ажил олгогчийн тодорхойлолт', 'Цалингийн хуудас'],
      process: '1 ажлын өдөр'
    }
  ],
  workingHours: 'Даваа-Баасан: 09:00-18:00, Бямба: 10:00-15:00',
  phone: '7711-1234',
  address: 'Улаанбаатар хот, Сүхбаатар дүүрэг',

  // ── Тусгай шалгуур ────────────────────────────
  eligibility: {
    student: {
      eligible: true,
      conditions: 'Оюутан зээл авах боломжтой ч ЭЦЭГ ЭХ эсвэл АХ ЭГЧ батлан даагч болох шаардлагатай. Зээлийн дээд хэмжээ: 1,500,000₮',
      recommend: 'Хэрэглээний зээл'
    },
    noInsurance: {
      eligible: true,
      conditions: 'Нийгмийн даатгал төлөөгүй ч тогтмол орлоготой бол зээл авч болно. Орлогын эх үүсвэрээ нотлох баримт (банкны хуулга, гэрээ г.м.) шаардлагатай.',
      recommend: 'Хэрэглээний зээл'
    },
    selfEmployed: {
      eligible: true,
      conditions: 'Хувиараа бизнес эрхэлдэг бол сүүлийн 6 сарын банкны хуулга, татварын тайлан хэрэгтэй.',
      recommend: 'Бизнесийн зээл'
    },
    badCredit: {
      eligible: false,
      conditions: 'Идэвхтэй муу зээлийн түүхтэй бол шууд татгалзана. Хуучин зээлээ хааж, 6 сарын дараа дахин хүсэлт гаргах боломжтой.',
      recommend: null
    },
    underAge: {
      eligible: false,
      conditions: '18 нас хүрээгүй иргэн зээл авах боломжгүй.',
      recommend: null
    },
    pensioner: {
      eligible: true,
      conditions: 'Тэтгэвэр авагч ахмадууд хэрэглээний зээл авах боломжтой. Тэтгэврийн картаа хуулбарлаж, нас 70-аас доош байх шаардлагатай.',
      recommend: 'Хэрэглээний зээл'
    },
    foreignCitizen: {
      eligible: false,
      conditions: 'Гадаадын иргэн зээл авах боломжгүй. Зөвхөн Монгол улсын иргэн авах боломжтой.',
      recommend: null
    }
  }
};

function buildSystemPrompt() {
  return ''; // AI-гүй үед хэрэгцээгүй
}

module.exports = { LOAN_KNOWLEDGE, buildSystemPrompt };