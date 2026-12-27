const list = (text: string): readonly string[] => text.trim().split(/\s+/);

/** 128 plain, kind describing words. */
export const DESCRIBERS = list(`
Amber Ample Autumn Bashful Beaming Blithe Bold Brave Breezy Brisk Bronze Bubbly Calm Candid Careful Cheerful
Chilly Civil Clever Cloudy Copper Cosy Crimson Crisp Curious Dapper Daring Dawn Dizzy Downy Dreamy Dusty
Eager Early Earnest Easy Fabled Faded Fair Famous Fancy Fearless Festive Fleet Floral Fluffy Fond Frank
Free Fresh Frosty Gallant Gentle Giant Giddy Gilded Glad Golden Grand Grateful Handy Happy Hardy Hasty
Hazel Hearty Helpful Hidden Honest Humble Hushed Indigo Ivory Jaunty Jolly Jovial Keen Kind Lasting Lively
Lofty Loyal Lucky Lunar Maple Mellow Merry Mighty Misty Modest Mossy Nimble Noble Noted Olive Orderly
Patient Peppy Placid Plucky Polite Prime Proud Quaint Quick Quiet Rapid Ready Regal Roaming Rosy Royal
Rustic Sandy Scarlet Serene Silver Smiling Snowy Spry Steady Sunny Swift Tidy Trusty Velvet Warm Witty
`);

/** 256 things people can picture. No brands, no people, nothing about money. */
export const THINGS = list(`
Acorn Almond Anchor Antler Anvil Apple Apricot Apron Arrow Aspen Atlas Avocado Badger Bagpipe Balloon Bamboo
Banjo Barley Barrel Basil Basket Beacon Beaver Beetle Bell Bicycle Biscuit Bison Blanket Bluebird Bobbin Bonnet
Boulder Bramble Breeze Brick Bridge Broom Bucket Buffalo Bugle Butter Button Cabbage Cabin Cactus Camel Candle
Canoe Canyon Caramel Cashew Castle Cedar Cello Cherry Chestnut Chimney Cinnamon Clover Cobbler Coconut Comet Compass
Corn Cottage Cotton Cricket Crocus Cucumber Cupboard Curlew Cushion Cypress Daisy Dolphin Donkey Drum Duckling Eagle
Elbow Elm Ember Falcon Feather Fern Ferry Fiddle Fig Finch Firefly Flannel Flask Flute Forest Fountain
Fox Gable Garlic Garnet Gazelle Geyser Ginger Giraffe Glacier Goose Gosling Granite Grape Grasshopper Guava Guitar
Hammer Hammock Harbour Harp Hawk Hazelnut Hedgehog Heron Hickory Hive Honey Hourglass Ibis Igloo Island Jacket
Jackal Jasmine Jigsaw Juniper Kettle Kingfisher Kite Ladder Ladle Lantern Lark Laurel Lemon Lemur Lentil Lettuce
Lighthouse Lilac Lime Linen Lizard Llama Locket Lotus Mallet Mandolin Mango Marble Marigold Meadow Melon Mitten
Monsoon Moose Mountain Muffin Mushroom Mustard Napkin Nectar Needle Nutmeg Oak Oatmeal Onion Orchard Orchid Osprey
Otter Owl Oyster Paddle Panther Papaya Parsley Parsnip Peach Peacock Peanut Pebble Pelican Pepper Petal Pheasant
Piano Pickle Pigeon Pillow Pineapple Plantain Plum Pocketknife Pomelo Poppy Porcupine Potato Prairie Puffin Pumpkin Quail
Quilt Rabbit Radish Raft Rainbow Raisin Raven Reed Ribbon Robin Rocket Rooster Rosemary Saddle Saffron Sailboat
Salmon Sandal Satchel Saucer Scarf Seagull Sesame Shovel Skylark Sparrow Spinach Spoon Squirrel Starling Stream Sunflower
Teapot Thimble Thistle Thunder Toucan Tractor Tulip Turnip Turtle Umbrella Valley Violin Walnut Walrus Willow Zebra
`);
