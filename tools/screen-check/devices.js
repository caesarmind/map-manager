'use strict';

/**
 * მოწყობილობები, რომლებზეც ეკრანები მოწმდება. ზომები CSS პიქსელებშია (ისე, როგორც ბრაუზერი ხედავს),
 * ტელეფონის ფიზიკური გარჩევადობა აქ არ მოქმედებს. touch: true — სენსორული (ღილაკის ზომა მოწმდება).
 */
module.exports = [
  { id: 'phone-320', label: 'პატარა ტელეფონი (iPhone SE 1, ძველი Android)', width: 320, height: 568, touch: true },
  { id: 'phone-360', label: 'Android (Galaxy A, Redmi)', width: 360, height: 780, touch: true },
  { id: 'phone-375', label: 'iPhone SE 2/3, iPhone 8', width: 375, height: 667, touch: true },
  { id: 'phone-393', label: 'iPhone 15/16, Pixel 8', width: 393, height: 852, touch: true },
  { id: 'phone-412', label: 'დიდი Android (Pixel Pro, Galaxy S Ultra)', width: 412, height: 915, touch: true },
  { id: 'phone-430', label: 'iPhone Pro Max / Plus', width: 430, height: 932, touch: true },
  { id: 'phone-land', label: 'ტელეფონი, გვერდულად', width: 844, height: 390, touch: true },
  { id: 'tablet-768', label: 'iPad mini, 8″ Android პლანშეტი', width: 768, height: 1024, touch: true },
  { id: 'tablet-820', label: 'iPad Air / iPad 10″', width: 820, height: 1180, touch: true },
  { id: 'tablet-1024', label: 'iPad Pro 12.9″', width: 1024, height: 1366, touch: true },
  { id: 'tablet-land', label: 'პლანშეტი, გვერდულად', width: 1180, height: 820, touch: true },
];

/** --quick: ყველაზე სარისკო ზომები */
module.exports.QUICK = ['phone-320', 'phone-393', 'tablet-768'];
